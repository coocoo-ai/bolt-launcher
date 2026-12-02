import { createHash } from 'crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'

// Modrinth asks every app to identify itself. Once the project has a public
// page, add it here, for example 'BoltLauncher/0.1.0 (github.com/you/bolt-launcher)'.
export const USER_AGENT = 'BoltLauncher/0.1.0'
export const API = 'https://api.modrinth.com/v2'

// Installed for every Fabric profile: Fabric API (most mods need it) and
// Mod Menu (the screen where most of these mods are configured).
export const SUPPORT_MODS = ['fabric-api', 'modmenu']

interface ModrinthFile {
  url: string
  filename: string
  primary: boolean
  hashes: { sha1?: string; sha512?: string }
}
interface ModrinthVersion {
  id: string
  project_id: string
  version_number: string
  name?: string
  version_type: 'release' | 'beta' | 'alpha'
  loaders: string[]
  game_versions: string[]
  date_published: string
  files: ModrinthFile[]
  dependencies: { project_id: string | null; dependency_type: string }[]
}
interface Wanted {
  projectId: string
  aliases: string[]
  versionNumber: string
  versionId: string
  file: ModrinthFile
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Modrinth returned ${res.status}.`)
  return res.json()
}

// The newest version of a project that works with this Minecraft version on Fabric.
// Releases are preferred over betas and alphas.
export async function findVersion(project: string, mcVersion: string, versionId?: string): Promise<ModrinthVersion | null> {
  if (versionId) {
    const version = (await getJson(`${API}/version/${encodeURIComponent(versionId)}`)) as ModrinthVersion | null
    const projectMatches =
      version?.project_id === project ||
      (version &&
        (await getJson(`${API}/project/${encodeURIComponent(project)}`))?.id === version.project_id)
    if (
      !version ||
      !projectMatches ||
      !version.loaders?.includes('fabric') ||
      !version.game_versions?.includes(mcVersion)
    ) {
      throw new Error(`Selected version ${versionId} is not compatible with Minecraft ${mcVersion} on Fabric.`)
    }
    return version
  }
  const query = `loaders=${encodeURIComponent('["fabric"]')}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
  const versions = (await getJson(`${API}/project/${encodeURIComponent(project)}/version?${query}`)) as
    | ModrinthVersion[]
    | null
  if (!versions?.length) return null
  return (
    versions.find((v) => v.version_type === 'release') ??
    versions.find((v) => v.version_type === 'beta') ??
    versions[0]
  )
}

// Works out every file to install: the chosen mods plus whatever they require.
async function resolve(projects: string[], mcVersion: string, versionIds: Record<string, string>) {
  const wanted = new Map<string, Wanted>()
  const skipped: string[] = []
  let queue = [...new Set(projects)]
  const seen = new Set<string>()

  while (queue.length > 0) {
    const batch = queue.filter((p) => !seen.has(p))
    batch.forEach((p) => seen.add(p))
    queue = []
    const results = await Promise.all(
      batch.map(async (p) => ({ project: p, version: await findVersion(p, mcVersion, versionIds[p]) }))
    )
    for (const { project, version } of results) {
      if (!version) {
        skipped.push(project)
        continue
      }
      const file = version.files.find((f) => f.primary) ?? version.files[0]
      if (!file) {
        skipped.push(project)
        continue
      }
      seen.add(version.project_id)
      const aliases = wanted.get(version.project_id)?.aliases ?? []
      if (!aliases.includes(project)) aliases.push(project)
      wanted.set(version.project_id, {
        projectId: version.project_id,
        aliases,
        versionNumber: version.version_number,
        versionId: version.id,
        file
      })
      for (const dep of version.dependencies) {
        if (dep.dependency_type === 'required' && dep.project_id && !seen.has(dep.project_id)) {
          queue.push(dep.project_id)
        }
      }
    }
  }
  const mods = [...wanted.values()]
  return { mods, files: mods.map((mod) => mod.file), skipped }
}

function hashOf(path: string, algorithm: 'sha1' | 'sha512'): string {
  return createHash(algorithm).update(readFileSync(path)).digest('hex')
}

function matches(path: string, file: ModrinthFile): boolean {
  if (file.hashes.sha512) return hashOf(path, 'sha512') === file.hashes.sha512
  if (file.hashes.sha1) return hashOf(path, 'sha1') === file.hashes.sha1
  return false
}

async function download(file: ModrinthFile, dest: string): Promise<void> {
  const res = await fetch(file.url, { headers: { 'User-Agent': USER_AGENT } })
  if (!res.ok) throw new Error(`Could not download ${file.filename} (${res.status}).`)
  const data = Buffer.from(await res.arrayBuffer())
  const tmp = `${dest}.part`
  writeFileSync(tmp, data)
  // Never keep a file that doesn't match the hash Modrinth published.
  if (!matches(tmp, file)) {
    rmSync(tmp, { force: true })
    throw new Error(`${file.filename} failed its safety check, so it was not installed.`)
  }
  renameSync(tmp, dest)
}

export interface ModInstallResult {
  installed: number
  skipped: string[]
  usedOffline: boolean
  versions: Record<string, string>
  versionIds: Record<string, string>
}

// Installs the profile's mods into <instance>/mods. Only files this launcher
// installed earlier are ever removed, so mods you add by hand stay untouched.
export async function installMods(
  instanceDir: string,
  mcVersion: string,
  projects: string[],
  onProgress: (done: number, total: number) => void,
  versionIds: Record<string, string> = {},
  includeSupportMods = true,
  includeModMenu = true
): Promise<ModInstallResult> {
  const modsDir = join(instanceDir, 'mods')
  const manifestPath = join(instanceDir, '.bolt-mods.json')
  mkdirSync(modsDir, { recursive: true })
  const previousManifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {}
  const previous: string[] = previousManifest.files ?? []

  let plan
  try {
    const supportMods = includeSupportMods
      ? SUPPORT_MODS.filter((project) => includeModMenu || project !== 'modmenu')
      : []
    plan = await resolve([...supportMods, ...projects], mcVersion, versionIds)
  } catch (e) {
    // No connection to Modrinth: carry on with what is already installed.
    const pinnedVersionsMatch =
      Object.entries(versionIds).every(([project, versionId]) => previousManifest.versionIds?.[project] === versionId) &&
      (!Object.keys(versionIds).length || previousManifest.mcVersion === mcVersion)
    if (pinnedVersionsMatch && previous.length > 0 && previous.every((f) => existsSync(join(modsDir, f)))) {
      return {
        installed: previous.length,
        skipped: [],
        usedOffline: true,
        versions: previousManifest.versions ?? {},
        versionIds: previousManifest.versionIds ?? {}
      }
    }
    throw new Error(`Could not get the mods from Modrinth. ${e instanceof Error ? e.message : ''}`.trim())
  }

  const keep = new Set(plan.files.map((f) => f.filename))
  for (const old of previous) {
    if (!keep.has(old)) rmSync(join(modsDir, old), { force: true })
  }

  let done = 0
  for (const file of plan.files) {
    const dest = join(modsDir, file.filename)
    if (!(existsSync(dest) && matches(dest, file))) await download(file, dest)
    onProgress(++done, plan.files.length)
  }

  const versions = Object.fromEntries(
    plan.mods.flatMap((mod) => [mod.projectId, ...mod.aliases].map((project) => [project, mod.versionNumber]))
  )
  const installedVersionIds = Object.fromEntries(
    plan.mods.flatMap((mod) => [mod.projectId, ...mod.aliases].map((project) => [project, mod.versionId]))
  )
  writeFileSync(manifestPath, JSON.stringify({ files: [...keep], versions, versionIds: installedVersionIds, mcVersion }, null, 2))
  // Sanity: leftover partial downloads from an interrupted run
  for (const name of readdirSync(modsDir)) if (name.endsWith('.part')) rmSync(join(modsDir, name), { force: true })
  return { installed: plan.files.length, skipped: plan.skipped, usedOffline: false, versions, versionIds: installedVersionIds }
}

export interface InstalledModVersion {
  versionNumber: string
  versionId?: string
}

export function installedVersionNumbers(
  instanceDir: string,
  projects: string[],
  mcVersion: string
): Record<string, InstalledModVersion> {
  const manifestPath = join(instanceDir, '.bolt-mods.json')
  if (!existsSync(manifestPath)) return {}
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (manifest.mcVersion !== mcVersion || !manifest.versions || typeof manifest.versions !== 'object') return {}
  const result: Record<string, InstalledModVersion> = {}
  for (const project of new Set(projects)) {
    const versionNumber = manifest.versions[project]
    if (typeof versionNumber === 'string') {
      const versionId = manifest.versionIds?.[project]
      result[project] = {
        versionNumber,
        ...(typeof versionId === 'string' ? { versionId } : {})
      }
    }
  }
  return result
}

// For showing "which version will I get" in the profile editor. It uses the same choice
// as the installer, so what is shown is what Play installs. A project with no compatible
// version is null. A project that could not be checked (no connection) is left out.
const versionCache = new Map<string, { at: number; value: string | null }>()
const VERSION_CACHE_MS = 10 * 60 * 1000

export async function latestVersionNumbers(
  projects: string[],
  mcVersion: string
): Promise<Record<string, string | null>> {
  const result: Record<string, string | null> = {}
  const todo: string[] = []
  const now = Date.now()
  for (const project of new Set(projects)) {
    const cached = versionCache.get(`${mcVersion}:${project}`)
    if (cached && now - cached.at < VERSION_CACHE_MS) result[project] = cached.value
    else todo.push(project)
  }
  // A few at a time, to be polite to Modrinth.
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async (project) => {
        try {
          const found = await findVersion(project, mcVersion)
          const value = found?.version_number ?? null
          versionCache.set(`${mcVersion}:${project}`, { at: Date.now(), value })
          result[project] = value
        } catch {
          // leave it out
        }
      })
    )
  }
  return result
}
