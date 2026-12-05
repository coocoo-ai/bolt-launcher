import { app } from 'electron'
import { access, copyFile, mkdir, readFile, readdir, stat, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import type { Settings } from '../settings'

type SyncOptions = Settings['syncSettings']

const syncRoot = () => join(app.getPath('userData'), 'synced-game-settings')
const RESOURCE_PACK_KEYS = ['resourcePacks', 'incompatibleResourcePacks']

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function copyIfExists(source: string, destination: string): Promise<void> {
  if (!(await exists(source))) return
  await mkdir(dirname(destination), { recursive: true })
  await copyFile(source, destination)
}

async function copyDirectoryContents(source: string, destination: string): Promise<void> {
  let entries
  try {
    entries = await readdir(source, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }

  await mkdir(destination, { recursive: true })
  for (const entry of entries) {
    const sourcePath = join(source, entry.name)
    const destinationPath = join(destination, entry.name)
    if (entry.isDirectory()) {
      await copyDirectoryContents(sourcePath, destinationPath)
    } else if (entry.isFile()) {
      await copyIfExists(sourcePath, destinationPath)
    }
  }
}

function selectionLines(contents: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const line of contents.split(/\r?\n/)) {
    const separator = line.indexOf(':')
    if (separator < 0) continue
    const key = line.slice(0, separator)
    if (RESOURCE_PACK_KEYS.includes(key)) result[key] = line
  }
  return result
}

function withSelectionLines(contents: string, selected: Record<string, string>): string {
  const lines = contents.split(/\r?\n/).filter((line) => {
    const separator = line.indexOf(':')
    return separator < 0 || !RESOURCE_PACK_KEYS.includes(line.slice(0, separator))
  })
  return [...lines, ...RESOURCE_PACK_KEYS.flatMap((key) => (selected[key] ? [selected[key]] : []))]
    .filter((line, index, all) => index < all.length - 1 || line !== '')
    .join('\n')
}

async function readSelection(path: string): Promise<Record<string, string>> {
  if (!(await exists(path))) return {}
  return selectionLines(await readFile(path, 'utf8'))
}

async function readSavedSelection(path: string): Promise<Record<string, string> | null> {
  if (!(await exists(path))) return null
  const parsed: unknown = JSON.parse(await readFile(path, 'utf8'))
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Saved resource pack selection is invalid.')
  }
  const result: Record<string, string> = {}
  for (const key of RESOURCE_PACK_KEYS) {
    const line = (parsed as Record<string, unknown>)[key]
    if (typeof line === 'string' && line.startsWith(`${key}:`)) result[key] = line
  }
  return result
}

async function writeSavedSelection(path: string, selection: Record<string, string>): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, JSON.stringify(selection, null, 2), 'utf8')
}

async function syncRegularFile(target: string, shared: string, save: boolean): Promise<void> {
  if (save) {
    await copyIfExists(target, shared)
  } else if (await exists(shared)) {
    await copyIfExists(shared, target)
  } else {
    await copyIfExists(target, shared)
  }
}

async function copyMissingDirectoryEntries(source: string, destination: string): Promise<void> {
  let entries
  try {
    entries = await readdir(source, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }

  await mkdir(destination, { recursive: true })
  for (const entry of entries) {
    const sourcePath = join(source, entry.name)
    const destinationPath = join(destination, entry.name)
    if (await exists(destinationPath)) continue
    if (entry.isDirectory()) {
      await copyDirectoryContents(sourcePath, destinationPath)
    } else if (entry.isFile()) {
      await copyIfExists(sourcePath, destinationPath)
    }
  }
}

async function prepareSyncedWorlds(instance: string): Promise<void> {
  const localSaves = join(instance, 'saves')
  const sharedSaves = join(syncRoot(), 'bolt-client-worlds')

  // Import worlds that existed only in this profile before syncing was enabled.
  // If a world name already exists in the shared folder, the shared copy wins.
  await copyMissingDirectoryEntries(localSaves, sharedSaves)
  await copyDirectoryContents(sharedSaves, localSaves)
}

async function saveSyncedWorlds(instance: string): Promise<void> {
  await copyDirectoryContents(join(instance, 'saves'), join(syncRoot(), 'bolt-client-worlds'))
}

export async function prepareSyncedSettings(instance: string, options: SyncOptions): Promise<void> {
  const shared = syncRoot()
  const targetOptions = join(instance, 'options.txt')
  const sharedOptions = join(shared, 'options.txt')
  const previousSelection = options.resourcePacks ? null : await readSelection(targetOptions)

  if (options.gameOptions) await syncRegularFile(targetOptions, sharedOptions, false)

  if (options.resourcePacks) {
    const targetPacks = join(instance, 'resourcepacks')
    const sharedPacks = join(shared, 'resourcepacks')
    if (await exists(sharedPacks)) {
      await copyDirectoryContents(sharedPacks, targetPacks)
    } else {
      await copyDirectoryContents(targetPacks, sharedPacks)
      await copyDirectoryContents(sharedPacks, targetPacks)
    }

    const selectionFile = join(shared, 'resource-pack-selection.json')
    let selection = await readSavedSelection(selectionFile)
    if (!selection) {
      selection = await readSelection(targetOptions)
      await writeSavedSelection(selectionFile, selection)
    }
    if (await exists(targetOptions)) {
      const contents = await readFile(targetOptions, 'utf8')
      await writeFile(targetOptions, withSelectionLines(contents, selection), 'utf8')
    }
  } else if (options.gameOptions && previousSelection && (await exists(targetOptions))) {
    const contents = await readFile(targetOptions, 'utf8')
    await writeFile(targetOptions, withSelectionLines(contents, previousSelection), 'utf8')
  }

  if (options.multiplayerServers) {
    await syncRegularFile(join(instance, 'servers.dat'), join(shared, 'servers.dat'), false)
  }
  if (options.creativeHotbars) {
    await syncRegularFile(join(instance, 'hotbar.nbt'), join(shared, 'hotbar.nbt'), false)
  }
  if (options.worlds) await prepareSyncedWorlds(instance)
}

export async function saveSyncedSettings(instance: string, options: SyncOptions): Promise<void> {
  const shared = syncRoot()
  const targetOptions = join(instance, 'options.txt')
  const sharedOptions = join(shared, 'options.txt')

  if (options.gameOptions && (await exists(targetOptions))) {
    if (!options.resourcePacks && (await exists(sharedOptions))) {
      const current = await readFile(targetOptions, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return ''
        throw error
      })
      const saved = await readFile(sharedOptions, 'utf8')
      await writeFile(targetOptions, withSelectionLines(current, selectionLines(saved)), 'utf8')
    }
    await syncRegularFile(targetOptions, sharedOptions, true)
  }

  if (options.resourcePacks) {
    const targetPacks = join(instance, 'resourcepacks')
    await copyDirectoryContents(targetPacks, join(shared, 'resourcepacks'))
    if (await exists(targetOptions)) {
      await writeSavedSelection(
        join(shared, 'resource-pack-selection.json'),
        await readSelection(targetOptions)
      )
    }
  }

  if (options.multiplayerServers) {
    await syncRegularFile(join(instance, 'servers.dat'), join(shared, 'servers.dat'), true)
  }
  if (options.creativeHotbars) {
    await syncRegularFile(join(instance, 'hotbar.nbt'), join(shared, 'hotbar.nbt'), true)
  }
  if (options.worlds) await saveSyncedWorlds(instance)
}

export async function prepareBoltClientConfig(instance: string): Promise<void> {
  const instanceConfig = join(instance, 'config', 'bolt-client.json')
  const sharedConfig = join(syncRoot(), 'bolt-client.json')

  if (await exists(sharedConfig)) {
    await copyIfExists(sharedConfig, instanceConfig)
    return
  }

  if (await exists(instanceConfig)) {
    await copyIfExists(instanceConfig, sharedConfig)
    return
  }

  let profiles
  try {
    profiles = await readdir(dirname(instance), { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }

  let latestConfig: string | null = null
  let latestModified = -1
  for (const profile of profiles) {
    if (!profile.isDirectory() || !profile.name.startsWith('pvp-')) continue
    const candidate = join(dirname(instance), profile.name, 'config', 'bolt-client.json')
    if (!(await exists(candidate))) continue
    const details = await stat(candidate)
    if (details.isFile() && details.mtimeMs > latestModified) {
      latestConfig = candidate
      latestModified = details.mtimeMs
    }
  }

  if (!latestConfig) return
  await copyIfExists(latestConfig, sharedConfig)
  await copyIfExists(sharedConfig, instanceConfig)
}

export async function saveBoltClientConfig(instance: string): Promise<void> {
  await syncRegularFile(
    join(instance, 'config', 'bolt-client.json'),
    join(syncRoot(), 'bolt-client.json'),
    true
  )
}
