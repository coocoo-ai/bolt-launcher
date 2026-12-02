import { ipcMain, shell } from 'electron'
import { warmCosmeticsVerifier } from '../cosmetics'
import { getAccount, signIn, signOut } from './service'

let running: AbortController | null = null

function warmVerifierInBackground(): void {
  void warmCosmeticsVerifier().catch((error: unknown) => {
    console.warn('Could not warm the cosmetics verifier in the background.', error)
  })
}

export function registerAuthIpc(): void {
  ipcMain.handle('auth:get-account', async () => {
    const account = await getAccount()
    if (account) warmVerifierInBackground()
    return account
  })

  ipcMain.handle('auth:sign-in', async (event) => {
    running?.abort()
    const controller = new AbortController()
    running = controller
    try {
      const account = await signIn((code) => {
        // Only ever open https pages in the browser.
        if (code.verificationUri.startsWith('https://')) shell.openExternal(code.verificationUri)
        event.sender.send('auth:device-code', code)
      }, controller.signal)
      warmVerifierInBackground()
      return { ok: true, account }
    } catch (e) {
      const error = e instanceof Error ? e : new Error('Sign-in failed.')
      return { ok: false, error: error.message, cancelled: error.name === 'AbortError' }
    } finally {
      if (running === controller) running = null
    }
  })

  ipcMain.handle('auth:cancel', () => {
    running?.abort()
  })

  ipcMain.handle('auth:sign-out', () => signOut())
}
