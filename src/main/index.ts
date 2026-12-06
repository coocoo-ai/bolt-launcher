import { app, BrowserWindow, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import { join } from 'path'
import { registerAuthIpc } from './auth/ipc'
import { registerCosmeticsIpc } from './cosmetics/ipc'
import { registerGameIpc } from './game/ipc'
import { registerNewsIpc } from './news/ipc'
import { hasActiveGame } from './game/play'

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1100,
    height: 700,
    minWidth: 1000,
    minHeight: 620,
    show: false,
    backgroundColor: '#171510',
    // Hide the native title bar but keep the native window buttons.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#171510', symbolColor: '#d7b36a', height: 40 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })

  // Show the window only once it has painted, so there's no white flash.
  win.once('ready-to-show', () => win.show())

  // Open links in the user's browser, never inside the launcher.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  registerAuthIpc()
  registerCosmeticsIpc()
  registerGameIpc()
  registerNewsIpc()
  createWindow()
  autoUpdater.checkForUpdatesAndNotify()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !hasActiveGame()) app.quit()
})
