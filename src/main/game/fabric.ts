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
  requestedLoaderVersion?: string
): Promise<ResolvedVersion> {
  const pointer = join(folder.versions, mcVersion, '.bolt-fabric')
  let id = requestedLoaderVersion ? '' : existsSync(pointer) ? readFileSync(pointer, 'utf8').trim() : ''

  if (!id || !existsSync(folder.getVersionJson(id))) {
    // Newest stable Fabric loader for this Minecraft version.
    const loaders = (await getJson(`${META}/${mcVersion}`)) as { loader: { version: string; stable: boolean } }[]
    const chosen = requestedLoaderVersion
      ? loaders.find((l) => l.loader.version === requestedLoaderVersion)
      : loaders.find((l) => l.loader.stable) ?? loaders[0]
    if (!chosen) throw new Error(`Fabric does not support Minecraft ${mcVersion} yet.`)

    // Fabric publishes a ready-made version file that builds on the vanilla one.
    const profile = await getJson(`${META}/${mcVersion}/${chosen.loader.version}/profile/json`)
    id = profile.id as string
    mkdirSync(join(folder.versions, id), { recursive: true })
    writeFileSync(folder.getVersionJson(id), JSON.stringify(profile, null, 2))
    if (!requestedLoaderVersion) writeFileSync(pointer, id)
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
