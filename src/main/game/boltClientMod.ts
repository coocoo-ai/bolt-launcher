import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import bundledMod1201Path from '../assets/bolt-client-1.0.0+mc1.20.1.jar?asset'
import bundledMod263Path from '../assets/bolt-client-1.0.0+mc26.3.jar?asset'
import bundledMod262Path from '../assets/bolt-client-1.0.0+mc26.2.jar?asset'
import bundledMod261Path from '../assets/bolt-client-1.0.0+mc26.1.jar?asset'
import bundledModPath from '../assets/bolt-client-1.0.0.jar?asset'
import bundledMod12110Path from '../assets/bolt-client-1.0.0+mc1.21.10.jar?asset'
import bundledMod1219Path from '../assets/bolt-client-1.0.0+mc1.21.9.jar?asset'
import bundledMod1218Path from '../assets/bolt-client-1.0.0+mc1.21.8.jar?asset'
import bundledMod1217Path from '../assets/bolt-client-1.0.0+mc1.21.7.jar?asset'
import bundledMod1216Path from '../assets/bolt-client-1.0.0+mc1.21.6.jar?asset'
import bundledMod1215Path from '../assets/bolt-client-1.0.0+mc1.21.5.jar?asset'
import bundledMod1214Path from '../assets/bolt-client-1.0.0+mc1.21.4.jar?asset'
import bundledMod1213Path from '../assets/bolt-client-1.0.0+mc1.21.3.jar?asset'
import bundledMod1212Path from '../assets/bolt-client-1.0.0+mc1.21.2.jar?asset'
import bundledMod1211Path from '../assets/bolt-client-1.0.0+mc1.21.1.jar?asset'
import bundledMod121Path from '../assets/bolt-client-1.0.0+mc1.21.jar?asset'

const MOD_FILE = 'bolt-client-1.0.0.jar'
const MANIFEST_FILE = '.bolt-client-mod-managed'
const BUNDLED_MODS: Record<string, string> = {
  '1.20.1': bundledMod1201Path,
  '26.3': bundledMod263Path,
  '26.2': bundledMod262Path,
  '26.1': bundledMod261Path,
  '1.21.8': bundledMod1218Path,
  '1.21.9': bundledMod1219Path,
  '1.21.10': bundledMod12110Path,
  '1.21.11': bundledModPath,
  '1.21.7': bundledMod1217Path,
  '1.21.6': bundledMod1216Path,
  '1.21.5': bundledMod1215Path,
  '1.21.4': bundledMod1214Path,
  '1.21.3': bundledMod1213Path,
  '1.21.2': bundledMod1212Path,
  '1.21.1': bundledMod1211Path,
  '1.21': bundledMod121Path
}

export function supportsBoltClientVersion(mcVersion: string): boolean {
  return Object.prototype.hasOwnProperty.call(BUNDLED_MODS, mcVersion)
}

export function syncBoltClientMod(instancePath: string, enabled: boolean, mcVersion: string): void {
  const modsPath = join(instancePath, 'mods')
  const modPath = join(modsPath, MOD_FILE)
  const manifestPath = join(instancePath, MANIFEST_FILE)
  const isManaged = existsSync(manifestPath) && readFileSync(manifestPath, 'utf8') === MOD_FILE

  if (!enabled) {
    if (isManaged) {
      rmSync(modPath, { force: true })
      rmSync(manifestPath, { force: true })
    }
    return
  }

  const modSourcePath = BUNDLED_MODS[mcVersion]
  if (!modSourcePath) {
    throw new Error(`The Bolt Client mod does not support Minecraft ${mcVersion}.`)
  }

  mkdirSync(modsPath, { recursive: true })
  if (existsSync(modPath) && !isManaged) {
    throw new Error(`A file named ${MOD_FILE} already exists in this profile's mods folder.`)
  }
  copyFileSync(modSourcePath, modPath)
  writeFileSync(manifestPath, MOD_FILE)
}
