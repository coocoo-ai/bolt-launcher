import { createHash, randomUUID } from 'crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'path'
import { open, openEntryReadStream, readAllEntries, readEntry } from '@xmcl/unzip'
import { Readable, Transform } from 'stream'
import { pipeline } from 'stream/promises'
import { instanceDir } from '../paths'
import { supportsBoltClientVersion } from './boltClientMod'

const FABRIC_META = 'https://meta.fabricmc.net/v2/versions/loader'
const MAX_ARCHIVE_ENTRIES = 20_000
const MAX_INDEX_SIZE = 5 * 1024 * 1024
const MAX_OVERRIDE_FILE_SIZE = 1024 * 1024 * 1024
const MAX_OVERRIDE_TOTAL_SIZE = 8 * 1024 * 1024 * 1024
const MIN_BOLT_FABRIC_LOADER = '0.20.1'

export interface ImportedPackMod {
  path: string
  name: string
  version?: string
  enabled: boolean
}

interface PackFile {
  path: string
  downloads: string[]
  size: number
  hashAlgorithm: 'sha1' | 'sha512'
  hash: string
}

interface PackIndex {
  name: string
  mcVersion: string
  loaderVersion: string
  files: PackFile[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function checkCancelled(signal: AbortSignal): void {
  if (signal.aborted) throw new Error('Modpack import cancelled.')
}

function safePackPath(value: string): string {
  if (
    !value ||
    value.includes('\0') ||
    value.includes('\\') ||
    value.startsWith('/') ||
    /^[a-zA-Z]:/.test(value) ||
    value.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    throw new Error(`The modpack contains an unsafe path: ${value}`)
  }
  return value
}

function targetPath(root: string, value: string): string {
  const packPath = safePackPath(value)
  const firstPart = packPath.split('/')[0]
  if (firstPart.startsWith('.bolt') || packPath === 'bolt-launch.log') {
    throw new Error(`The modpack attempts to overwrite launcher data: ${packPath}`)
  }
  const target = resolve(root, ...packPath.split('/'))
  const fromRoot = relative(root, target)
  if (!fromRoot || fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) {
    throw new Error(`The modpack contains an unsafe path: ${value}`)
  }
  return target
}

function parseIndex(value: unknown): PackIndex {
  if (!isRecord(value) || value.formatVersion !== 1 || value.game !== 'minecraft') {
    throw new Error('This is not a supported Modrinth modpack.')
  }
  const dependencies = value.dependencies
  if (
    !isRecord(dependencies) ||
    typeof dependencies.minecraft !== 'string' ||
    !/^[a-zA-Z0-9._-]{1,80}$/.test(dependencies.minecraft)
  ) {
    throw new Error('The modpack is missing its Minecraft version.')
  }
  if (
    typeof dependencies['fabric-loader'] !== 'string' ||
    !/^[a-zA-Z0-9._+-]{1,80}$/.test(dependencies['fabric-loader'])
  ) {
    throw new Error('Only Fabric modpacks can be imported.')
  }
  if (!Array.isArray(value.files) || value.files.length > MAX_ARCHIVE_ENTRIES) {
    throw new Error('The modpack contains an invalid number of files.')
  }

  const files: PackFile[] = []
  const seen = new Set<string>()
  for (const raw of value.files) {
    if (!isRecord(raw) || typeof raw.path !== 'string') {
      throw new Error('The modpack contains an invalid file entry.')
    }
    const path = safePackPath(raw.path)
    if (seen.has(path)) throw new Error(`The modpack contains the file more than once: ${path}`)
    seen.add(path)

    const env = isRecord(raw.env) ? raw.env : {}
    if (env.client === 'unsupported') continue

    const hashes = raw.hashes
    const downloads = raw.downloads
    if (
      !isRecord(hashes) ||
      !Array.isArray(downloads) ||
      downloads.length === 0 ||
      !downloads.every((url) => typeof url === 'string' && url.startsWith('https://')) ||
      !Number.isSafeInteger(raw.fileSize) ||
      (raw.fileSize as number) < 0
    ) {
      throw new Error(`The modpack contains incomplete download information for ${path}.`)
    }

    const sha512 = hashes.sha512
    const sha1 = hashes.sha1
    const hashAlgorithm = typeof sha512 === 'string' && sha512.length > 0 ? 'sha512' : 'sha1'
    const hash = hashAlgorithm === 'sha512' ? sha512 : sha1
    const expectedHashLength = hashAlgorithm === 'sha512' ? 128 : 40
    if (typeof hash !== 'string' || hash.length !== expectedHashLength || !/^[a-fA-F0-9]+$/.test(hash)) {
      throw new Error(`The modpack has no usable checksum for ${path}.`)
    }

    files.push({
      path,
      downloads: downloads as string[],
      size: raw.fileSize as number,
      hashAlgorithm,
      hash
    })
  }
  return {
    name: typeof value.name === 'string' && value.name.trim() ? value.name.trim().slice(0, 40) : 'Imported modpack',
    mcVersion: dependencies.minecraft,
    loaderVersion: dependencies['fabric-loader'],
    files
  }
}

function isAtLeastVersion(version: string, minimum: string): boolean {
  const parse = (value: string) => {
    const match = /^(\d+)\.(\d+)\.(\d+)(?:\+.*)?$/.exec(value)
    return match ? match.slice(1, 4).map(Number) : null
  }
  const actual = parse(version)
  const required = parse(minimum)
  if (!actual || !required) return false
  for (let i = 0; i < 3; i++) {
    if (actual[i] !== required[i]) return actual[i] > required[i]
  }
  return true
}

async function resolveFabricLoader(
  mcVersion: string,
  requestedVersion: string,
  signal: AbortSignal,
  requireBoltLoader: boolean
): Promise<string> {
  const response = await fetch(`${FABRIC_META}/${encodeURIComponent(mcVersion)}`, {
    headers: { 'User-Agent': 'BoltLauncher/0.1.0' },
    signal
  })
  if (!response.ok) throw new Error(`Could not check Fabric support (${response.status}).`)
  const loaders = (await response.json()) as { loader?: { version?: string; stable?: boolean } }[]
  if (!requireBoltLoader) {
    if (!loaders.some((item) => item.loader?.version === requestedVersion)) {
      throw new Error(`Fabric loader ${requestedVersion} is not available for Minecraft ${mcVersion}.`)
    }
    return requestedVersion
  }

  const compatible = loaders
    .filter((item) => item.loader?.version && isAtLeastVersion(item.loader.version, MIN_BOLT_FABRIC_LOADER))
    .sort((a, b) => Number(b.loader?.stable === true) - Number(a.loader?.stable === true))
  const selected = compatible[0]?.loader?.version
  if (!selected) {
    throw new Error(`Bolt Client Base needs Fabric Loader ${MIN_BOLT_FABRIC_LOADER} or later for Minecraft ${mcVersion}.`)
  }
  return selected
}

async function describePackMod(root: string, path: string): Promise<ImportedPackMod> {
  const filename = path.split('/').pop() ?? path
  const fallbackName = filename.replace(/\.jar$/i, '').replace(/[_-]+/g, ' ').slice(0, 100)
  let jar: Awaited<ReturnType<typeof open>> | undefined
  try {
    jar = await open(join(root, ...path.split('/')), { lazyEntries: true, autoClose: false })
    const entries = await readAllEntries(jar)
    const metadataEntry = entries.find((entry) => entry.fileName === 'fabric.mod.json' || entry.fileName === 'quilt.mod.json')
    if (metadataEntry && metadataEntry.uncompressedSize <= 1024 * 1024) {
      const metadata = JSON.parse((await readEntry(jar, metadataEntry)).toString('utf8')) as Record<string, any>
      const quiltMetadata = metadata.quilt_loader?.metadata ?? {}
      const name = typeof metadata.name === 'string' ? metadata.name : quiltMetadata.name
      const version = typeof metadata.version === 'string' ? metadata.version : quiltMetadata.version
      if (typeof name === 'string' && name.trim()) {
        return {
          path,
          name: name.trim().slice(0, 100),
          ...(typeof version === 'string' && version.trim() ? { version: version.trim().slice(0, 80) } : {}),
          enabled: true
        }
      }
    }
  } catch {
    // Keep the pack filename as a useful fallback when a mod omits readable metadata.
  } finally {
    jar?.close()
  }
  return { path, name: fallbackName || 'Unknown mod', enabled: true }
}

export function isPackModPathSafe(path: unknown): path is string {
  if (typeof path !== 'string' || path.length > 500 || !path.startsWith('mods/') || !path.toLowerCase().endsWith('.jar')) return false
  try {
    safePackPath(path)
    return true
  } catch {
    return false
  }
}

function packMetadataPath(instancePath: string): string {
  return join(instancePath, '.bolt-mrpack.json')
}

function readPackMetadata(instancePath: string): Record<string, unknown> {
  try {
    const value = JSON.parse(readFileSync(packMetadataPath(instancePath), 'utf8'))
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

export function savePackModIndex(instancePath: string, mods: ImportedPackMod[]): void {
  writeFileSync(packMetadataPath(instancePath), JSON.stringify({ ...readPackMetadata(instancePath), mods }, null, 2))
}

/** Applies pack toggles and removals before launch, preserving disabled jars so they can be re-enabled. */
export function syncPackMods(instancePath: string, mods: ImportedPackMod[]): void {
  const metadata = readPackMetadata(instancePath)
  const previousMods = Array.isArray(metadata.mods) ? metadata.mods : []
  const currentPaths = new Set(mods.filter((mod) => isPackModPathSafe(mod.path)).map((mod) => mod.path))
  const previousPaths = new Set(previousMods.flatMap((mod: any) =>
    isPackModPathSafe(mod?.path) ? [mod.path] : []
  ))

  for (const path of previousPaths) {
    if (currentPaths.has(path)) continue
    const source = targetPath(instancePath, path)
    rmSync(source, { force: true })
    rmSync(`${source}.bolt-disabled`, { force: true })
  }

  for (const mod of mods) {
    if (!isPackModPathSafe(mod.path)) continue
    const source = targetPath(instancePath, mod.path)
    const disabled = `${source}.bolt-disabled`
    if (mod.enabled === false) {
      if (existsSync(source)) {
        if (existsSync(disabled)) rmSync(disabled, { force: true })
        renameSync(source, disabled)
      }
    } else if (existsSync(disabled)) {
      if (existsSync(source)) rmSync(disabled, { force: true })
      else renameSync(disabled, source)
    }
  }

  writeFileSync(packMetadataPath(instancePath), JSON.stringify({ ...metadata, mods }, null, 2))
}

export async function scanPackMods(instancePath: string): Promise<ImportedPackMod[]> {
  const modsRoot = join(instancePath, 'mods')
  if (!existsSync(modsRoot)) return []
  const managedManifest = join(instancePath, '.bolt-client-mod-managed')
  const managedMod = existsSync(managedManifest) ? readFileSync(managedManifest, 'utf8').trim() : ''
  const launcherManagedNames = new Set<string>(managedMod ? [managedMod] : [])
  try {
    const installedManifest = JSON.parse(readFileSync(join(instancePath, '.bolt-mods.json'), 'utf8'))
    if (Array.isArray(installedManifest.files)) {
      for (const name of installedManifest.files) {
        if (typeof name === 'string' && name.endsWith('.jar') && !name.includes('/') && !name.includes('\\')) {
          launcherManagedNames.add(name)
        }
      }
    }
  } catch {
    // Profiles without launcher-installed mods have no .bolt-mods.json manifest.
  }
  const paths: string[] = []
  const visit = (directory: string, prefix: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
      const fullPath = join(directory, entry.name)
      if (entry.isDirectory()) visit(fullPath, relativePath)
      else if (
        entry.isFile() &&
        entry.name.toLowerCase().endsWith('.jar') &&
        !launcherManagedNames.has(entry.name) &&
        !/^bolt-upload-[a-f0-9]{32}\.jar$/i.test(entry.name)
      ) {
        paths.push(`mods/${relativePath}`)
      }
    }
  }
  visit(modsRoot, '')
  const mods: ImportedPackMod[] = []
  for (let i = 0; i < paths.length; i += 8) {
    mods.push(...await Promise.all(paths.slice(i, i + 8).map((path) => describePackMod(instancePath, path))))
  }
  return mods
}

async function downloadPackFile(file: PackFile, root: string, signal: AbortSignal): Promise<void> {
  const destination = targetPath(root, file.path)
  mkdirSync(dirname(destination), { recursive: true })
  const temporary = `${destination}.part`
  let lastError: unknown

  for (const url of file.downloads) {
    checkCancelled(signal)
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'BoltLauncher/0.1.0' }, signal })
      if (!response.ok) throw new Error(`Download returned ${response.status}.`)
      if (!response.body) throw new Error('The download returned no data.')
      if (new URL(response.url || url).protocol !== 'https:') throw new Error('The download redirected to an insecure URL.')

      const hash = createHash(file.hashAlgorithm)
      let size = 0
      const hasher = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          size += chunk.length
          if (size > file.size) {
            callback(new Error(`Downloaded file is larger than expected: ${file.path}`))
            return
          }
          hash.update(chunk)
          callback(null, chunk)
        }
      })
      await pipeline(
        Readable.fromWeb(response.body as import('stream/web').ReadableStream<Uint8Array>),
        hasher,
        createWriteStream(temporary),
        { signal }
      )

      const actualHash = hash.digest('hex')
      if (size !== file.size || actualHash.toLowerCase() !== file.hash.toLowerCase()) {
        throw new Error(`Downloaded file failed its size or checksum check: ${file.path}`)
      }
      renameSync(temporary, destination)
      return
    } catch (error) {
      rmSync(temporary, { force: true })
      if (signal.aborted) throw new Error('Modpack import cancelled.')
      lastError = error
    }
  }

  const detail = lastError instanceof Error ? lastError.message : 'unknown download error'
  throw new Error(`Could not download ${file.path}: ${detail}`)
}

async function extractOverrides(
  entries: Awaited<ReturnType<typeof readAllEntries>>,
  archive: Awaited<ReturnType<typeof open>>,
  root: string,
  signal: AbortSignal
): Promise<number> {
  let totalSize = 0
  const modFiles = new Set<string>()

  const overrideEntries = entries
    .filter(
      (entry) =>
        !entry.fileName.endsWith('/') &&
        (entry.fileName.startsWith('overrides/') || entry.fileName.startsWith('client-overrides/'))
    )
    .sort((a, b) => Number(a.fileName.startsWith('client-overrides/')) - Number(b.fileName.startsWith('client-overrides/')))

  for (const entry of overrideEntries) {
    checkCancelled(signal)
    const prefix = entry.fileName.startsWith('overrides/')
      ? 'overrides/'
      : entry.fileName.startsWith('client-overrides/')
        ? 'client-overrides/'
        : ''

    const path = safePackPath(entry.fileName.slice(prefix.length))
    if (entry.uncompressedSize > MAX_OVERRIDE_FILE_SIZE) {
      throw new Error(`An override file is too large to import: ${path}`)
    }
    totalSize += entry.uncompressedSize
    if (totalSize > MAX_OVERRIDE_TOTAL_SIZE) throw new Error('The modpack overrides are too large to import.')

    const destination = targetPath(root, path)
    mkdirSync(dirname(destination), { recursive: true })
    let size = 0
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length
        if (size > MAX_OVERRIDE_FILE_SIZE || size > entry.uncompressedSize) {
          callback(new Error(`An override file is larger than expected: ${path}`))
          return
        }
        callback(null, chunk)
      }
    })
    await pipeline(await openEntryReadStream(archive, entry), limit, createWriteStream(destination), { signal })
    if (size !== entry.uncompressedSize) throw new Error(`An override file failed its size check: ${path}`)
    if (path.startsWith('mods/') && path.toLowerCase().endsWith('.jar')) modFiles.add(path)
  }
  return modFiles.size
}

export async function importMrpack(
  archivePath: string,
  profileId: string,
  signal: AbortSignal,
  includeBoltClientMod = false
): Promise<{ name: string; mcVersion: string; loaderVersion: string; modCount: number; mods: ImportedPackMod[] }> {
  if (!/^custom-[a-zA-Z0-9._-]{1,120}$/.test(profileId)) throw new Error('Invalid profile ID.')

  const destination = instanceDir(profileId)
  if (existsSync(destination)) throw new Error('A profile with this ID already exists.')
  const staging = join(dirname(destination), `.import-${profileId}-${randomUUID()}`)
  mkdirSync(staging, { recursive: true })

  let archive: Awaited<ReturnType<typeof open>> | undefined
  try {
    archive = await open(archivePath, { lazyEntries: true, autoClose: false })
    const entries = await readAllEntries(archive)
    if (entries.length > MAX_ARCHIVE_ENTRIES) throw new Error('The modpack archive contains too many files.')

    const indexEntry = entries.find((entry) => entry.fileName === 'modrinth.index.json')
    if (!indexEntry || indexEntry.uncompressedSize > MAX_INDEX_SIZE) {
      throw new Error('The modpack is missing a valid modrinth.index.json file.')
    }
    const index = parseIndex(JSON.parse((await readEntry(archive, indexEntry)).toString('utf8')))
    if (includeBoltClientMod && !supportsBoltClientVersion(index.mcVersion)) {
      throw new Error(`Bolt Client Base does not support Minecraft ${index.mcVersion}. Import this pack as a Custom setup instead.`)
    }
    checkCancelled(signal)
    const loaderVersion = await resolveFabricLoader(
      index.mcVersion,
      index.loaderVersion,
      signal,
      includeBoltClientMod
    )

    const mods = new Set(index.files.filter((file) => file.path.startsWith('mods/') && file.path.toLowerCase().endsWith('.jar')).map((file) => file.path))
    for (let i = 0; i < index.files.length; i += 4) {
      checkCancelled(signal)
      const results = await Promise.allSettled(index.files.slice(i, i + 4).map((file) => downloadPackFile(file, staging, signal)))
      const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      if (failed) throw failed.reason
    }

    await extractOverrides(entries, archive, staging, signal)
    for (const entry of entries) {
      if (
        entry.fileName.startsWith('overrides/mods/') ||
        entry.fileName.startsWith('client-overrides/mods/')
      ) {
        if (entry.fileName.toLowerCase().endsWith('.jar')) {
          const prefix = entry.fileName.startsWith('overrides/') ? 'overrides/' : 'client-overrides/'
          mods.add(safePackPath(entry.fileName.slice(prefix.length)))
        }
      }
    }

    checkCancelled(signal)
    const modPaths = [...mods]
    const packMods: ImportedPackMod[] = []
    for (let i = 0; i < modPaths.length; i += 8) {
      checkCancelled(signal)
      const batch = await Promise.all(modPaths.slice(i, i + 8).map((path) => describePackMod(staging, path)))
      packMods.push(...batch)
    }
    writeFileSync(
      join(staging, '.bolt-mrpack.json'),
      JSON.stringify({ name: index.name, mcVersion: index.mcVersion, loaderVersion, mods: packMods })
    )
    archive.close()
    archive = undefined
    renameSync(staging, destination)
    return {
      name: index.name,
      mcVersion: index.mcVersion,
      loaderVersion,
      modCount: packMods.length,
      mods: packMods
    }
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    throw error
  } finally {
    archive?.close()
  }
}
