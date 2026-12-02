import { app } from 'electron'
import { join } from 'path'

// Everything Bolt Launcher downloads lives inside the app's own data folder.
//   minecraft/  shared game files: versions, libraries, assets
//   runtime/    Java, downloaded from Mojang
//   instances/  one folder per profile: worlds, options, logs (and later, mods)
export const gameRoot = () => join(app.getPath('userData'), 'minecraft')
export const runtimeRoot = () => join(app.getPath('userData'), 'runtime')
export const instanceDir = (profileId: string) =>
  join(app.getPath('userData'), 'instances', profileId.replace(/[^a-zA-Z0-9._-]/g, '_'))
