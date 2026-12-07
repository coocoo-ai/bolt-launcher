import { app } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { profileInstanceDir } from './profileFolders'

export interface StoredMod {
  name: string
  why?: string
  project?: string
  icon?: string
  enabled: boolean
  versionId?: string
  versionNumber?: string
  localFile?: string
}

export interface StoredProfile {
  id: string
  name: string
  kind: 'custom'
  mcVersion: string
  loader: 'Fabric' | 'Vanilla'
  image?: string
  modpack?: { name: string; modCount: number; loaderVersion: string; mods?: StoredPackMod[] }
  boltClientMod?: boolean
  mods: StoredMod[]
}

export interface StoredPackMod {
  name: string
  version?: string
  path?: string
  enabled?: boolean
}

const SAFE_ID = /^[a-zA-Z0-9._-]+$/
const MOD_ID = /^[a-zA-Z0-9_-]{2,64}$/
const UPLOADED_MOD_ID = /^[a-f0-9]{32}$/
const file = () => join(app.getPath('userData'), 'profiles.json')

function safePackModPath(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('mods/') && value.toLowerCase().endsWith('.jar') &&
    !value.includes('\\') && !value.includes('\0') &&
    value.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
}

function cleanMod(raw: any): StoredMod | null {
  if (typeof raw?.name !== 'string' || !raw.name.trim()) return null
  const mod: StoredMod = { name: raw.name.trim().slice(0, 80), enabled: raw.enabled !== false }
  if (typeof raw.why === 'string' && raw.why) mod.why = raw.why.slice(0, 200)
  if (typeof raw.project === 'string' && MOD_ID.test(raw.project)) mod.project = raw.project
  if (typeof raw.versionId === 'string' && MOD_ID.test(raw.versionId) && typeof raw.versionNumber === 'string') {
    mod.versionId = raw.versionId
    mod.versionNumber = raw.versionNumber.slice(0, 80)
  }
  if (typeof raw.localFile === 'string' && UPLOADED_MOD_ID.test(raw.localFile)) mod.localFile = raw.localFile
  if (typeof raw.icon === 'string' && raw.icon.startsWith('https://cdn.modrinth.com/') && raw.icon.length <= 300) {
    mod.icon = raw.icon
  }
  return mod
}

// Anything read from disk or sent from the UI is checked before it is trusted.
export function sanitizeProfiles(raw: unknown): StoredProfile[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: StoredProfile[] = []
  for (const p of raw.slice(0, 100)) {
    if (typeof p?.id !== 'string' || !p.id.startsWith('custom-') || !SAFE_ID.test(p.id) || seen.has(p.id)) continue
    if (typeof p.mcVersion !== 'string' || !SAFE_ID.test(p.mcVersion)) continue
    seen.add(p.id)
    const loader: StoredProfile['loader'] = p.loader === 'Vanilla' && !p.modpack ? 'Vanilla' : 'Fabric'
    const packMods = Array.isArray(p.modpack?.mods)
      ? p.modpack.mods.slice(0, 20_000).flatMap((mod: any) => {
          if (typeof mod?.name !== 'string' || !mod.name.trim()) return []
          return [{
            name: mod.name.trim().slice(0, 100),
            ...(typeof mod.version === 'string' && mod.version.trim()
              ? { version: mod.version.trim().slice(0, 80) }
              : {}),
            ...(safePackModPath(mod.path) ? { path: mod.path } : {}),
            enabled: mod.enabled !== false
          }]
        })
      : undefined
    result.push({
      id: p.id,
      name: typeof p.name === 'string' && p.name.trim() ? p.name.slice(0, 40) : 'Profile',
      kind: 'custom',
      mcVersion: p.mcVersion,
      loader,
      ...(typeof p.image === 'string' &&
      p.image.length <= 1_500_000 &&
      /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(p.image)
        ? { image: p.image }
        : {}),
      ...(typeof p.modpack?.name === 'string' &&
      p.modpack.name.trim() &&
      Number.isInteger(p.modpack.modCount) &&
      p.modpack.modCount >= 0 &&
      p.modpack.modCount <= 20_000 &&
      typeof p.modpack.loaderVersion === 'string' &&
      /^[a-zA-Z0-9._+-]{1,80}$/.test(p.modpack.loaderVersion)
        ? {
            modpack: {
              name: p.modpack.name.slice(0, 80),
              modCount: p.modpack.modCount,
              loaderVersion: p.modpack.loaderVersion,
              ...(packMods ? { mods: packMods } : {})
            }
          }
        : {}),
      ...(p.boltClientMod === true ? { boltClientMod: true } : {}),
      mods: loader === 'Vanilla'
        ? []
        : Array.isArray(p.mods)
        ? (p.mods.slice(0, 100).map(cleanMod).filter(Boolean) as StoredMod[])
        : []
    })
  }
  return result
}

export function loadProfiles(): StoredProfile[] {
  try {
    return sanitizeProfiles(JSON.parse(readFileSync(file(), 'utf8')))
  } catch {
    return []
  }
}

export function saveProfiles(raw: unknown): void {
  try {
    const previous = loadProfiles()
    const next = sanitizeProfiles(raw)
    const userDataPath = app.getPath('userData')
    for (const profile of next) {
      const oldProfile = previous.find((item) => item.id === profile.id)
      const destination = profileInstanceDir(userDataPath, profile.id, next)
      const source = oldProfile
        ? profileInstanceDir(userDataPath, profile.id, previous)
        : join(userDataPath, 'instances', profile.id.replace(/[^a-zA-Z0-9._-]/g, '_'))
      if (source !== destination && existsSync(source) && !existsSync(destination)) renameSync(source, destination)
    }
    writeFileSync(file(), JSON.stringify(next, null, 2))
  } catch {
    // Not being able to save should never crash the launcher.
  }
}
