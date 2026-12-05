import { app } from 'electron'
import { existsSync, renameSync } from 'fs'
import { join } from 'path'
import { loadProfiles } from './profiles'
import { profileInstanceDir } from './profileFolders'

// Everything Bolt Launcher downloads lives inside the app's own data folder.
//   minecraft/  shared game files: versions, libraries, assets
//   runtime/    Java, downloaded from Mojang
//   instances/  one folder per profile name: worlds, options, logs, mods, and resource packs
export const gameRoot = () => join(app.getPath('userData'), 'minecraft')
export const runtimeRoot = () => join(app.getPath('userData'), 'runtime')
export const instanceDir = (profileId: string) => {
  const userDataPath = app.getPath('userData')
  const profiles = loadProfiles()
  const destination = profileInstanceDir(userDataPath, profileId, profiles)
  const legacy = join(userDataPath, 'instances', profileId.replace(/[^a-zA-Z0-9._-]/g, '_'))
  if (legacy !== destination && existsSync(legacy) && !existsSync(destination)) renameSync(legacy, destination)
  return destination
}
