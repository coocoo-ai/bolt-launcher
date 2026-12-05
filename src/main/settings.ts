import { app } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

export interface Settings {
  memoryGb: number
  closeOnLaunch: boolean
  stayOnProfileEditor: boolean
  resolution: { width: number; height: number; fullscreen: boolean }
  syncSettings: {
    gameOptions: boolean
    multiplayerServers: boolean
    resourcePacks: boolean
    creativeHotbars: boolean
    worlds: boolean
  }
  // Development only: launch with a made-up name instead of a Microsoft account.
  devOffline: { enabled: boolean; username: string }
}

export const DEFAULT_SETTINGS: Settings = {
  memoryGb: 4,
  closeOnLaunch: true,
  stayOnProfileEditor: false,
  resolution: { width: 1280, height: 720, fullscreen: false },
  syncSettings: {
    gameOptions: true,
    multiplayerServers: true,
    resourcePacks: true,
    creativeHotbars: true,
    worlds: true
  },
  devOffline: { enabled: false, username: 'BoltDev' }
}

const USERNAME = /^[A-Za-z0-9_]{3,16}$/
const file = () => join(app.getPath('userData'), 'settings.json')
let cache: Settings | null = null

// Accepts anything, returns valid settings. Bad values fall back to `base`.
function sanitize(raw: any, base: Settings): Settings {
  const memory = Number(raw?.memoryGb)
  const dev = raw?.devOffline ?? {}
  const resolution = raw?.resolution ?? {}
  const sync = raw?.syncSettings ?? {}
  const width = Number(resolution.width)
  const height = Number(resolution.height)
  return {
    memoryGb: Number.isFinite(memory) ? Math.min(16, Math.max(2, Math.round(memory))) : base.memoryGb,
    closeOnLaunch: typeof raw?.closeOnLaunch === 'boolean' ? raw.closeOnLaunch : base.closeOnLaunch,
    stayOnProfileEditor:
      typeof raw?.stayOnProfileEditor === 'boolean' ? raw.stayOnProfileEditor : base.stayOnProfileEditor,
    resolution: {
      width: Number.isInteger(width) && width >= 320 && width <= 7680 ? width : base.resolution.width,
      height: Number.isInteger(height) && height >= 240 && height <= 4320 ? height : base.resolution.height,
      fullscreen:
        typeof resolution.fullscreen === 'boolean' ? resolution.fullscreen : base.resolution.fullscreen
    },
    syncSettings: {
      gameOptions: typeof sync.gameOptions === 'boolean' ? sync.gameOptions : base.syncSettings.gameOptions,
      multiplayerServers:
        typeof sync.multiplayerServers === 'boolean' ? sync.multiplayerServers : base.syncSettings.multiplayerServers,
      resourcePacks: typeof sync.resourcePacks === 'boolean' ? sync.resourcePacks : base.syncSettings.resourcePacks,
      creativeHotbars:
        typeof sync.creativeHotbars === 'boolean' ? sync.creativeHotbars : base.syncSettings.creativeHotbars,
      worlds: typeof sync.worlds === 'boolean' ? sync.worlds : base.syncSettings.worlds
    },
    devOffline: {
      enabled: typeof dev.enabled === 'boolean' ? dev.enabled : base.devOffline.enabled,
      username:
        typeof dev.username === 'string' && USERNAME.test(dev.username) ? dev.username : base.devOffline.username
    }
  }
}

export function getSettings(): Settings {
  if (!cache) {
    try {
      cache = sanitize(JSON.parse(readFileSync(file(), 'utf8')), DEFAULT_SETTINGS)
    } catch {
      cache = DEFAULT_SETTINGS
    }
  }
  return cache
}

export function updateSettings(patch: any): Settings {
  const current = getSettings()
  cache = sanitize(
    {
      ...current,
      ...patch,
      resolution: { ...current.resolution, ...(patch?.resolution ?? {}) },
      syncSettings: { ...current.syncSettings, ...(patch?.syncSettings ?? {}) },
      devOffline: { ...current.devOffline, ...(patch?.devOffline ?? {}) }
    },
    current
  )
  try {
    writeFileSync(file(), JSON.stringify(cache, null, 2))
  } catch {
    // If saving fails, the new settings still apply until the launcher closes.
  }
  return cache
}
