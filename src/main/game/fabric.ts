import { MinecraftFolder, Version, type ResolvedVersion } from '@xmcl/core'
import { installDependenciesTask } from '@xmcl/installer'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

const META = 'https://meta.fabricmc.net/v2/versions/loader'

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { 'User-Agent': 'BoltLauncher/0.1.0' } })
  if (!res.ok) throw new Error(`Could not reach Fabric (${res.status}).`)
  return res.json()
}

// Makes sure Fabric is installed on top of vanilla `mcVersion`, and returns the
// version to launch. The chosen Fabric version is remembered, so later launches
// work without contacting Fabric at all.
export async function ensureFabric(
  folder: MinecraftFolder,
  mcVersion: string,
  makeContext: (task: { progress: number; total: number }) => { onUpdate: () => void },
  requestedLoaderVersion?: string,
  minimumLoaderVersion?: string
): Promise<ResolvedVersion> {
  const pointer = join(folder.versions, mcVersion, '.bolt-fabric')
  const requestedMeetsMinimum = !minimumLoaderVersion || !!requestedLoaderVersion && isAtLeastVersion(requestedLoaderVersion, minimumLoaderVersion)
  let id = requestedMeetsMinimum && requestedLoaderVersion
    ? ''
    : minimumLoaderVersion
      ? ''
      : existsSync(pointer) ? readFileSync(pointer, 'utf8').trim() : ''

  if (!id || !existsSync(folder.getVersionJson(id))) {
    const loaders = (await getJson(`${META}/${mcVersion}`)) as { loader: { version: string; stable: boolean } }[]
    const compatible = minimumLoaderVersion
      ? loaders.filter((loader) => isAtLeastVersion(loader.loader.version, minimumLoaderVersion))
      : loaders
    const chosenRequested = requestedMeetsMinimum && requestedLoaderVersion
      ? loaders.find((l) => l.loader.version === requestedLoaderVersion)
      : undefined
    const chosen = chosenRequested ?? ((!requestedLoaderVersion || minimumLoaderVersion)
      ? compatible.find((l) => l.loader.stable) ?? compatible[0]
      : undefined)
    if (!chosen) throw new Error(`Fabric does not support Minecraft ${mcVersion} yet.`)

    // Fabric publishes a ready-made version file that builds on the vanilla one.
    const profile = await getJson(`${META}/${mcVersion}/${chosen.loader.version}/profile/json`)
    id = profile.id as string
    mkdirSync(join(folder.versions, id), { recursive: true })
    writeFileSync(folder.getVersionJson(id), JSON.stringify(profile, null, 2))
    if (!requestedLoaderVersion && !minimumLoaderVersion) writeFileSync(pointer, id)
  }

  const resolved = await Version.parse(folder, id)
  const doneMarker = join(folder.versions, id, '.bolt-ok')
  if (!existsSync(doneMarker)) {
    const task = installDependenciesTask(resolved)
    await task.startAndWait(makeContext(task))
    writeFileSync(doneMarker, '')
  }
  return resolved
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
