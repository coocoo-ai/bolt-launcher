// What the Play button area shows while a game is starting or running.
export interface GameState {
  status: 'idle' | 'working' | 'running'
  message: string
  percent?: number
  error?: string
}

export const IDLE_GAME: GameState = { status: 'idle', message: '' }

// Used until the real settings arrive from the main process.
export const DEFAULT_SETTINGS: LauncherSettings = {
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
