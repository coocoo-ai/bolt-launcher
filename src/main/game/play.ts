import { app } from 'electron'
import { getPlatform, launch, MinecraftFolder, Version, type ResolvedVersion } from '@xmcl/core'
import {
  DEFAULT_RUNTIME_ALL_URL,
  getVersionList,
  installJavaRuntimeTask,
  installTask,
  type JavaRuntimeManifest
} from '@xmcl/installer'
import { createHash } from 'crypto'
import { closeSync, createReadStream, existsSync, mkdirSync, openSync, writeFileSync } from 'fs'
import { join } from 'path'
import { pipeline } from 'stream/promises'
import { getFreshSession } from '../auth/service'
import { ensureFabric } from './fabric'
import { installMods } from './mods'
import { syncUploadedMods } from './uploadedMods'
import { isPackModPathSafe, syncPackMods, type ImportedPackMod } from './mrpack'
import { supportsBoltClientVersion, syncBoltClientMod } from './boltClientMod'
import {
  prepareBoltClientConfig,
  prepareSyncedSettings,
  saveBoltClientConfig,
  saveSyncedSettings
} from './syncSettings'
import { gameRoot, instanceDir, runtimeRoot } from '../paths'
import { getSettings } from '../settings'
import { offlineUuid } from './offline'

export interface PlayRequest {
  profileId: string
  mcVersion: string
  loader: 'fabric' | 'vanilla'
  // Modrinth project slugs or IDs
  mods: string[]
  uploadedMods?: Array<{ localFile: string; enabled: boolean }>
  packMods?: ImportedPackMod[]
  modVersions?: Record<string, string>
  loaderVersion?: string
  modpack?: boolean
  includeModMenu?: boolean
  includeBoltClientMod?: boolean
}

export interface GameProgress {
  stage: 'account' | 'game' | 'java' | 'fabric' | 'mods' | 'launching' | 'running'
  message: string
  percent?: number
}

interface GameAccount {
  name: string
  uuid: string
  accessToken: string
  userType: 'mojang' | 'legacy'
}

const SAFE_ID = /^[a-zA-Z0-9._-]+$/
const SAFE_LOADER_VERSION = /^[a-zA-Z0-9._+-]{1,80}$/
const MOD_ID = /^[a-zA-Z0-9_-]{2,64}$/
const EARLY_EXIT_WINDOW_MS = 7000
const HASH_VALIDATION_CONCURRENCY = 8

// True from the moment Play is pressed until the game has closed.
let busy = false

export function hasActiveGame(): boolean {
  return busy
}

function createLimitedChecksumValidator() {
  let active = 0
  const waiting: Array<() => void> = []

  return (checksum: { algorithm: string; hash: string }) => ({
    async validate(destination: string, url: string) {
      if (active >= HASH_VALIDATION_CONCURRENCY) {
        await new Promise<void>((resolve) => waiting.push(resolve))
      } else {
        active += 1
      }

      try {
        const digest = createHash(checksum.algorithm)
        await pipeline(createReadStream(destination), digest)
        const actual = digest.digest('hex')
        if (actual !== checksum.hash) {
          throw new Error(
            `File ${destination} (${url}) ${checksum.algorithm} checksum does not match. Expected ${checksum.hash}, got ${actual}.`
          )
        }
      } finally {
        const next = waiting.shift()
        if (next) next()
        else active -= 1
      }
    }
  })
}

async function resolveAccount(): Promise<GameAccount> {
  const dev = getSettings().devOffline
  // Offline accounts exist only for testing and are ignored in released builds.
  if (!app.isPackaged && dev.enabled) {
    return { name: dev.username, uuid: offlineUuid(dev.username), accessToken: 'offline', userType: 'legacy' }
  }
  const session = await getFreshSession()
  return { name: session.name, uuid: session.uuid, accessToken: session.accessToken, userType: 'mojang' }
}

// Turns a download task into progress updates, at most a few times a second.
function progressContext(
  task: { progress: number; total: number },
  stage: GameProgress['stage'],
  message: string,
  emit: (p: GameProgress) => void
) {
  let last = 0
  return {
    onUpdate() {
      const now = Date.now()
      if (now - last < 150) return
      last = now
      const percent =
        task.total > 0 && task.progress > 0
          ? Math.min(99, Math.floor((task.progress / task.total) * 100))
          : undefined
      emit({ stage, message, percent })
    }
  }
}

// Which Java download list entry matches this computer.
function javaPlatformKey(): string {
  const { name } = getPlatform()
  const arch = String(getPlatform().arch)
  if (name === 'windows') return arch === 'arm64' ? 'windows-arm64' : arch === 'x86' || arch === 'x32' ? 'windows-x86' : 'windows-x64'
  if (name === 'osx') return arch === 'arm64' ? 'mac-os-arm64' : 'mac-os'
  return arch === 'x86' || arch === 'x32' ? 'linux-i386' : 'linux'
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Could not download ${url} (${res.status}).`)
  return res.json()
}

// The installer library has its own version of this, but it crashes with
// "invalid throwOnError" because of the network library it ships with.
// This does the same job with the built-in fetch.
async function fetchJavaManifest(component: string): Promise<JavaRuntimeManifest> {
  const index = await getJson(DEFAULT_RUNTIME_ALL_URL)
  const target = index[javaPlatformKey()]?.[component]?.[0]
  if (!target) throw new Error(`Java "${component}" is not available for this computer.`)
  const detail = await getJson(target.manifest.url)
  return { files: detail.files, target: component, version: target.version }
}

function findJava(root: string): string | null {
  const candidates =
    process.platform === 'win32'
      ? ['bin/javaw.exe', 'bin/java.exe']
      : process.platform === 'darwin'
        ? ['jre.bundle/Contents/Home/bin/java', 'bin/java']
        : ['bin/java']
  for (const candidate of candidates) {
    const path = join(root, candidate)
    if (existsSync(path)) return path
  }
  return null
}

export async function play(
  req: PlayRequest,
  emit: (p: GameProgress) => void,
  onExit: (code: number | null, error?: string) => void
): Promise<void> {
  if (
    !req ||
    !SAFE_ID.test(req.profileId) ||
    !SAFE_ID.test(req.mcVersion) ||
    !['fabric', 'vanilla'].includes(req.loader) ||
    (req.loaderVersion !== undefined &&
      (typeof req.loaderVersion !== 'string' || !SAFE_LOADER_VERSION.test(req.loaderVersion))) ||
    (req.modpack !== undefined && typeof req.modpack !== 'boolean') ||
    (req.packMods !== undefined && (!req.modpack || !Array.isArray(req.packMods) || req.packMods.length > 20_000 ||
      !req.packMods.every((mod) => typeof mod === 'object' && mod !== null &&
        isPackModPathSafe(mod.path) && typeof mod.name === 'string' && mod.name.length > 0 && mod.name.length <= 100 &&
        typeof mod.enabled === 'boolean' &&
        (mod.version === undefined || typeof mod.version === 'string' && mod.version.length <= 80)))) ||
    (req.includeModMenu !== undefined && typeof req.includeModMenu !== 'boolean') ||
    (req.includeBoltClientMod !== undefined && typeof req.includeBoltClientMod !== 'boolean') ||
    !Array.isArray(req.mods) ||
    req.mods.length > 100 ||
    !req.mods.every((m) => typeof m === 'string' && MOD_ID.test(m)) ||
    (req.uploadedMods !== undefined &&
      (!Array.isArray(req.uploadedMods) ||
        req.uploadedMods.length > 100 ||
        !req.uploadedMods.every(
          (mod: unknown) =>
            typeof mod === 'object' &&
            mod !== null &&
            typeof (mod as Record<string, unknown>).localFile === 'string' &&
            /^[a-f0-9]{32}$/.test((mod as Record<string, string>).localFile) &&
            typeof (mod as Record<string, unknown>).enabled === 'boolean'
        ))) ||
    (req.loader === 'vanilla' && req.uploadedMods?.length) ||
    (req.modVersions !== undefined &&
      (typeof req.modVersions !== 'object' ||
        req.modVersions === null ||
        Array.isArray(req.modVersions) ||
        !Object.entries(req.modVersions).every(
          ([project, versionId]) => req.mods.includes(project) && MOD_ID.test(project) && typeof versionId === 'string' && MOD_ID.test(versionId)
        )))
  ) {
    throw new Error('Invalid profile.')
  }
  if (req.includeBoltClientMod && (req.loader !== 'fabric' || !supportsBoltClientVersion(req.mcVersion))) {
    throw new Error('The Bolt Client mod supports Minecraft 1.20.1, 1.21, 1.21.1, 1.21.2, 1.21.3, 1.21.4, 1.21.5, 1.21.6, 1.21.7, 1.21.8, 1.21.9, 1.21.10, 1.21.11, 26.1, 26.2, and 26.3 on Fabric only.')
  }
  if (busy) throw new Error('Minecraft is already starting or running.')
  busy = true
  let handedOff = false

  try {
    // 1. Account first, so a sign-in problem fails before any big download.
    emit({ stage: 'account', message: 'Checking your account…' })
    const account = await resolveAccount()

    // 2. Minecraft itself (version file, game jar, libraries, assets).
    const folder = new MinecraftFolder(gameRoot())
    const versionDone = join(folder.versions, req.mcVersion, '.bolt-ok')
    let resolved: ResolvedVersion
    if (existsSync(versionDone)) {
      resolved = await Version.parse(folder, req.mcVersion)
    } else {
      emit({ stage: 'game', message: 'Getting version info…' })
      const list = await getVersionList()
      const meta = list.versions.find((v) => v.id === req.mcVersion)
      if (!meta) throw new Error(`Minecraft ${req.mcVersion} was not found.`)
      const task = installTask(meta, folder, { checksumValidatorResolver: createLimitedChecksumValidator() })
      resolved = await task.startAndWait(progressContext(task, 'game', 'Downloading Minecraft…', emit))
      mkdirSync(join(folder.versions, req.mcVersion), { recursive: true })
      writeFileSync(versionDone, '')
    }

    // 3. Java, the exact version this Minecraft version asks for.
    const component = resolved.javaVersion?.component ?? 'jre-legacy'
    const javaDir = join(runtimeRoot(), component)
    const javaDone = join(javaDir, '.bolt-ok')
    let javaPath = existsSync(javaDone) ? findJava(javaDir) : null
    if (!javaPath) {
      emit({ stage: 'java', message: 'Getting Java…' })
      const manifest = await fetchJavaManifest(component)
      const task = installJavaRuntimeTask({ destination: javaDir, manifest })
      await task.startAndWait(progressContext(task, 'java', 'Downloading Java…', emit))
      writeFileSync(javaDone, '')
      javaPath = findJava(javaDir)
      if (!javaPath) throw new Error('Java was downloaded, but the launcher could not find it.')
    }

    // 4. Fabric and the profile's mods.
    const instance = instanceDir(req.profileId)
    mkdirSync(instance, { recursive: true })
    let toLaunch: ResolvedVersion = resolved
    let note = ''
    if (req.loader === 'fabric') {
      emit({ stage: 'fabric', message: 'Setting up Fabric…' })
      toLaunch = await ensureFabric(
        folder,
        req.mcVersion,
        (task) => progressContext(task, 'fabric', 'Downloading Fabric…', emit),
        req.loaderVersion,
        req.includeBoltClientMod ? '0.20.1' : undefined
      )

      emit({ stage: 'mods', message: 'Getting mods…', percent: 0 })
      const result = await installMods(
        instance,
        req.mcVersion,
        req.mods,
        (done, total) => emit({ stage: 'mods', message: 'Getting mods…', percent: Math.floor((done / total) * 100) }),
        req.modVersions,
        !req.modpack,
        req.includeModMenu !== false
      )
      syncUploadedMods(instance, req.uploadedMods ?? [])
      if (result.usedOffline) note = ' (could not reach Modrinth, used installed mods)'
      else if (result.skipped.length > 0) note = ` (no ${req.mcVersion} version of: ${result.skipped.join(', ')})`
    }
    if (req.modpack && req.packMods) syncPackMods(instance, req.packMods)
    syncBoltClientMod(instance, req.includeBoltClientMod === true, req.mcVersion)

    // 5. Start the game. Its output goes to a log file instead of a pipe,
    //    so the game keeps running even if the launcher closes.
    emit({ stage: 'launching', message: 'Starting Minecraft…' })
    const savedSyncOptions = getSettings().syncSettings
    const syncOptions = {
      ...savedSyncOptions,
      worlds: savedSyncOptions.worlds && req.profileId === `pvp-${req.mcVersion}`
    }
    await prepareSyncedSettings(instance, syncOptions)
    if (req.includeBoltClientMod === true) await prepareBoltClientConfig(instance)
    const logPath = join(instance, 'bolt-launch.log')
    const logFd = openSync(logPath, 'w')
    const maxMemory = getSettings().memoryGb * 1024
    let child
    try {
      child = await launch({
        gamePath: instance,
        resourcePath: folder.root,
        version: toLaunch,
        javaPath,
        gameProfile: { name: account.name, id: account.uuid },
        accessToken: account.accessToken,
        userType: account.userType,
        launcherName: 'Bolt Launcher',
        launcherBrand: 'Bolt',
        minMemory: Math.min(1024, maxMemory),
        maxMemory,
        resolution: getSettings().resolution,
        extraExecOption: { detached: true, stdio: ['ignore', logFd, logFd] }
      })
    } finally {
      closeSync(logFd)
    }

    // 6. If the game dies within a few seconds, something is wrong: say so.
    const early = await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), EARLY_EXIT_WINDOW_MS)
      child.once('exit', (code) => {
        clearTimeout(timer)
        resolve(code ?? -1)
      })
    })
    if (early !== null) {
      throw new Error(`Minecraft closed right after starting (exit code ${early}). The log is at ${logPath}`)
    }

    handedOff = true
    child.unref()
    child.once('exit', (code) => {
      void Promise.all([
        saveSyncedSettings(instance, syncOptions),
        req.includeBoltClientMod === true ? saveBoltClientConfig(instance) : Promise.resolve()
      ])
        .then(() => {
          busy = false
          onExit(code)
        })
        .catch((error: unknown) => {
          busy = false
          onExit(
            code,
            `Minecraft closed, but settings could not be synced: ${
              error instanceof Error ? error.message : 'Unknown sync error.'
            }`
          )
        })
    })
    emit({ stage: 'running', message: `Minecraft is running${note}` })
  } finally {
    if (!handedOff) busy = false
  }
}
