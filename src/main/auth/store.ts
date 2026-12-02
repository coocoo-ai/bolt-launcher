import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'

export interface SavedAccount {
  name: string
  uuid: string
  refreshToken: string
  minecraftAccessToken?: string
  minecraftAccessTokenExpiresAt?: number
  microsoftIdToken?: string
  microsoftIdTokenExpiresAt?: number
  skinUrl?: string
  skinModel?: 'slim' | 'classic'
}

const file = () => join(app.getPath('userData'), 'account.bin')
const SAFE_SKIN_URL = /^https:\/\/textures\.minecraft\.net\/texture\/[a-f0-9]{32,128}$/i

// Authentication tokens are encrypted with the operating system's keychain
// (safeStorage). If encryption isn't available, nothing is written.
export function saveAccount(account: SavedAccount): void {
  if (!safeStorage.isEncryptionAvailable()) return
  writeFileSync(file(), safeStorage.encryptString(JSON.stringify(account)))
}

export function loadAccount(): SavedAccount | null {
  try {
    if (!existsSync(file()) || !safeStorage.isEncryptionAvailable()) return null
    const raw = JSON.parse(safeStorage.decryptString(readFileSync(file()))) as SavedAccount
    if (
      typeof raw.name !== 'string' ||
      typeof raw.uuid !== 'string' ||
      typeof raw.refreshToken !== 'string'
    ) {
      return null
    }
    const minecraftAccessToken =
      typeof raw.minecraftAccessToken === 'string' && raw.minecraftAccessToken.length <= 8192
        ? raw.minecraftAccessToken
        : undefined
    const minecraftAccessTokenExpiresAt =
      typeof raw.minecraftAccessTokenExpiresAt === 'number' &&
      Number.isFinite(raw.minecraftAccessTokenExpiresAt)
        ? raw.minecraftAccessTokenExpiresAt
        : undefined
    const microsoftIdToken =
      typeof raw.microsoftIdToken === 'string' && raw.microsoftIdToken.length <= 8192
        ? raw.microsoftIdToken
        : undefined
    const microsoftIdTokenExpiresAt =
      typeof raw.microsoftIdTokenExpiresAt === 'number' &&
      Number.isFinite(raw.microsoftIdTokenExpiresAt)
        ? raw.microsoftIdTokenExpiresAt
        : undefined
    return {
      name: raw.name,
      uuid: raw.uuid,
      refreshToken: raw.refreshToken,
      ...(minecraftAccessToken && minecraftAccessTokenExpiresAt
        ? { minecraftAccessToken, minecraftAccessTokenExpiresAt }
        : {}),
      ...(microsoftIdToken && microsoftIdTokenExpiresAt
        ? { microsoftIdToken, microsoftIdTokenExpiresAt }
        : {}),
      ...(typeof raw.skinUrl === 'string' && SAFE_SKIN_URL.test(raw.skinUrl) ? { skinUrl: raw.skinUrl } : {}),
      ...(raw.skinModel === 'slim' || raw.skinModel === 'classic' ? { skinModel: raw.skinModel } : {})
    }
  } catch {
    return null
  }
}

export function clearAccount(): void {
  rmSync(file(), { force: true })
}
