export interface ModEntry {
  name: string
  why?: string
  // Modrinth slug/ID, when the mod comes from Modrinth.
  project?: string
  // A small picture of the mod, from Modrinth's image host
  icon?: string
  enabled?: boolean
  versionId?: string
  versionNumber?: string
  // ID of a launcher-managed local .jar in app data.
  localFile?: string
}

export interface Profile {
  id: string
  name: string
  // official = made and updated by you, custom = made by the player
  kind: 'official' | 'custom'
  mcVersion: string
  loader: 'Fabric' | 'Vanilla'
  image?: string
  modpack?: {
    name: string
    modCount: number
    loaderVersion: string
    mods?: { name: string; version?: string; path?: string; enabled?: boolean }[]
  }
  boltClientMod?: boolean
  mods: ModEntry[]
}

export const PVP_NAME = 'Bolt Client'

// Bolt Client's built-in mod supports these Minecraft versions.
export const PVP_VERSIONS = ['26.3', '26.2', '26.1', '1.21.11', '1.21.10', '1.21.9', '1.21.8', '1.21.7', '1.21.6', '1.21.5', '1.21.4', '1.21.3', '1.21.2', '1.21.1', '1.21', '1.20.1']

// Stable releases available to custom profiles, newest first.
export const CUSTOM_PROFILE_VERSIONS = [
  '26.3',
  '26.2',
  '26.1',
  '1.21.11',
  '1.21.10',
  '1.21.9',
  '1.21.8',
  '1.21.7',
  '1.21.6',
  '1.21.5',
  '1.21.4',
  '1.21.3',
  '1.21.2',
  '1.21.1',
  '1.21',
  '1.20.6',
  '1.20.5',
  '1.20.4',
  '1.20.3',
  '1.20.2',
  '1.20.1',
  '1.20',
  '1.19.4',
  '1.19.3',
  '1.19.2',
  '1.19.1',
  '1.19',
  '1.18.2',
  '1.18.1',
  '1.18',
  '1.17.1',
  '1.17',
  '1.16.5',
  '1.16.4',
  '1.16.3',
  '1.16.2',
  '1.16.1',
  '1.16'
]

// The Bolt Client mod is bundled separately so it stays out of editable mod lists.
export const PVP_MODS: ModEntry[] = [
  { name: 'Sodium', why: 'Improves rendering performance', project: 'sodium' }
]

// Bolt Client is a single profile; its currently supported version is pinned.
export const BOLT_CLIENT: Profile = {
  id: 'bolt-client',
  name: PVP_NAME,
  kind: 'official',
  mcVersion: PVP_VERSIONS[0],
  loader: 'Fabric',
  boltClientMod: true,
  mods: PVP_MODS
}

// Versions visible in Bolt Client's picker, but not yet supported by its mod set.
export const COMING_SOON_VERSIONS = [
  ...CUSTOM_PROFILE_VERSIONS.filter((version) => !PVP_VERSIONS.includes(version)),
  '1.8.9'
]

export function profileLabel(p: Profile): string {
  return `${p.name} ${p.mcVersion}`
}
