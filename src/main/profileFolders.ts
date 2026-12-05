import { join } from 'path'

export interface ProfileFolderEntry {
  id: string
  name: string
}

function safeFolderName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').trim()
  const safe = cleaned || 'Profile'
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(safe) ? `_${safe}` : safe
}

export function profileFolderName(profileId: string, profiles: readonly ProfileFolderEntry[]): string {
  const entries = [{ id: 'bolt-client', name: 'Bolt Client' }, ...profiles.filter((profile) => profile.id !== 'bolt-client')]
  const used = new Set<string>()
  for (const profile of entries) {
    const baseName = safeFolderName(profile.name)
    let folderName = baseName
    let suffix = 2
    while (used.has(folderName.toLocaleLowerCase())) folderName = `${baseName} (${suffix++})`
    used.add(folderName.toLocaleLowerCase())
    if (profile.id === profileId) return folderName
  }
  return safeFolderName(profileId)
}

export function profileInstanceDir(
  userDataPath: string,
  profileId: string,
  profiles: readonly ProfileFolderEntry[]
): string {
  return join(userDataPath, 'instances', profileFolderName(profileId, profiles))
}
