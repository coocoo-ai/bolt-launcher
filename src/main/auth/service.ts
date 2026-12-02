import {
  AuthError,
  exchangeForMinecraft,
  pollForToken,
  refreshMsTokens,
  requestDeviceCode,
  type DeviceCode,
  type Session
} from './microsoft'
import { clearAccount, loadAccount, saveAccount, type SavedAccount } from './store'

// What the UI is allowed to know. Tokens never leave the main process.
export interface Account {
  name: string
  uuid: string
  skinUrl?: string
  skinModel?: 'slim' | 'classic'
}

export interface AppliedSkinAccount extends Account {
  skinUrl: string
  skinModel: 'slim' | 'classic'
}

type SkinModel = 'slim' | 'classic'

const SAFE_SKIN_URL = /^https:\/\/textures\.minecraft\.net\/texture\/[a-f0-9]{32,128}$/i

// Kept in memory too, so signing in still works for this session even if
// the keychain isn't available to save it.
let current: SavedAccount | null = null
let minecraftLoginRetryUntil = 0
let identityTokenReauthRequired = false

const IDENTITY_TOKEN_REAUTH_MESSAGE =
  'Microsoft did not return an identity token. Sign out and sign in again to link your Minecraft account.'

function remember(account: SavedAccount): void {
  current = account
  saveAccount(account)
}

function getSaved(): SavedAccount | null {
  return current ?? (current = loadAccount())
}

function cachedSession(account: SavedAccount): Session | null {
  if (
    !account.minecraftAccessToken ||
    !account.minecraftAccessTokenExpiresAt ||
    account.minecraftAccessTokenExpiresAt <= Date.now()
  ) {
    return null
  }
  return {
    accessToken: account.minecraftAccessToken,
    accessTokenExpiresAt: account.minecraftAccessTokenExpiresAt,
    name: account.name,
    uuid: account.uuid,
    ...(account.skinUrl ? { skinUrl: account.skinUrl } : {}),
    ...(account.skinModel ? { skinModel: account.skinModel } : {})
  }
}

export async function getAccount(): Promise<Account | null> {
  const saved = getSaved()
  if (!saved) return null
  if (saved.skinUrl && saved.skinModel) {
    return {
      name: saved.name,
      uuid: saved.uuid,
      skinUrl: saved.skinUrl,
      skinModel: saved.skinModel
    }
  }
  try {
    const session = await getFreshSession()
    return {
      name: session.name,
      uuid: session.uuid,
      ...(session.skinUrl ? { skinUrl: session.skinUrl } : {}),
      ...(session.skinModel ? { skinModel: session.skinModel } : {})
    }
  } catch (error) {
    console.error('Could not load the Minecraft skin for the signed-in account.', error)
    return {
      name: saved.name,
      uuid: saved.uuid,
      ...(saved.skinUrl ? { skinUrl: saved.skinUrl } : {}),
      ...(saved.skinModel ? { skinModel: saved.skinModel } : {})
    }
  }
}

export async function signIn(onCode: (code: DeviceCode) => void, signal: AbortSignal): Promise<Account> {
  const { deviceCode, interval, info } = await requestDeviceCode(signal)
  signal.throwIfAborted() // don't open a browser for a sign-in that was already cancelled
  onCode(info)
  const ms = await pollForToken(deviceCode, interval, info.expiresIn, signal)
  const session = await exchangeForMinecraft(ms.accessToken, signal)
  identityTokenReauthRequired = false
  remember({
    name: session.name,
    uuid: session.uuid,
    refreshToken: ms.refreshToken,
    minecraftAccessToken: session.accessToken,
    minecraftAccessTokenExpiresAt: session.accessTokenExpiresAt,
    ...(ms.idToken && ms.idTokenExpiresAt
      ? { microsoftIdToken: ms.idToken, microsoftIdTokenExpiresAt: ms.idTokenExpiresAt }
      : {}),
    ...(session.skinUrl ? { skinUrl: session.skinUrl } : {}),
    ...(session.skinModel ? { skinModel: session.skinModel } : {})
  })
  return {
    name: session.name,
    uuid: session.uuid,
    ...(session.skinUrl ? { skinUrl: session.skinUrl } : {}),
    ...(session.skinModel ? { skinModel: session.skinModel } : {})
  }
}

export function signOut(): void {
  current = null
  minecraftLoginRetryUntil = 0
  identityTokenReauthRequired = false
  clearAccount()
}

export async function getFreshIdentityToken(): Promise<string> {
  const saved = getSaved()
  if (!saved) throw new AuthError('Sign in to manage cosmetics.', 'expired')
  if (identityTokenReauthRequired) throw new AuthError(IDENTITY_TOKEN_REAUTH_MESSAGE)
  if (
    saved.microsoftIdToken &&
    saved.microsoftIdTokenExpiresAt &&
    saved.microsoftIdTokenExpiresAt > Date.now() + 60_000
  ) {
    return saved.microsoftIdToken
  }

  const ms = await refreshMsTokens(saved.refreshToken)
  remember({
    ...saved,
    refreshToken: ms.refreshToken,
    ...(ms.idToken && ms.idTokenExpiresAt
      ? { microsoftIdToken: ms.idToken, microsoftIdTokenExpiresAt: ms.idTokenExpiresAt }
      : {})
  })
  if (!ms.idToken || !ms.idTokenExpiresAt) {
    identityTokenReauthRequired = true
    throw new AuthError(IDENTITY_TOKEN_REAUTH_MESSAGE)
  }
  return ms.idToken
}

// Reuse a still-valid Minecraft session to avoid unnecessary authentication calls.
export async function getFreshSession(): Promise<Session> {
  const saved = getSaved()
  if (!saved) throw new AuthError('Sign in to play.', 'expired')
  const cached = cachedSession(saved)
  if (cached) return cached

  const retrySeconds = Math.ceil((minecraftLoginRetryUntil - Date.now()) / 1000)
  if (retrySeconds > 0) {
    throw new AuthError(
      `Minecraft is temporarily rate-limiting sign-in. Try again in about ${retrySeconds} seconds.`,
      'rate_limited',
      retrySeconds
    )
  }

  try {
    const ms = await refreshMsTokens(saved.refreshToken)
    const session = await exchangeForMinecraft(ms.accessToken)
    remember({
      name: session.name,
      uuid: session.uuid,
      refreshToken: ms.refreshToken,
      minecraftAccessToken: session.accessToken,
      minecraftAccessTokenExpiresAt: session.accessTokenExpiresAt,
      ...(ms.idToken && ms.idTokenExpiresAt
        ? { microsoftIdToken: ms.idToken, microsoftIdTokenExpiresAt: ms.idTokenExpiresAt }
        : saved.microsoftIdToken && saved.microsoftIdTokenExpiresAt
          ? {
              microsoftIdToken: saved.microsoftIdToken,
              microsoftIdTokenExpiresAt: saved.microsoftIdTokenExpiresAt
            }
          : {}),
      ...(session.skinUrl ? { skinUrl: session.skinUrl } : {}),
      ...(session.skinModel ? { skinModel: session.skinModel } : {})
    })
    return session
  } catch (error) {
    if (error instanceof AuthError && error.code === 'rate_limited') {
      minecraftLoginRetryUntil = Date.now() + (error.retryAfterSeconds ?? 60) * 1000
    }
    throw error
  }
}

export async function applyMinecraftSkin(
  skin: { png: Uint8Array } | { url: string },
  model: SkinModel
): Promise<AppliedSkinAccount> {
  const session = await getFreshSession()
  const form = new FormData()
  if ('png' in skin) {
    form.set('file', new Blob([new Uint8Array(skin.png)], { type: 'image/png' }), 'skin.png')
  } else {
    if (!SAFE_SKIN_URL.test(skin.url)) throw new Error('The saved skin URL is invalid.')
    form.set('url', skin.url)
  }
  form.set('variant', model)

  const update = await fetch('https://api.minecraftservices.com/minecraft/profile/skins', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${session.accessToken}` },
    body: form,
    redirect: 'error'
  })
  if (!update.ok) {
    const body = await update.json().catch(() => null)
    const reason =
      typeof body === 'object' &&
      body !== null &&
      'errorMessage' in body &&
      typeof body.errorMessage === 'string'
        ? body.errorMessage
        : `HTTP ${update.status}`
    throw new Error(`Minecraft could not apply the skin (${reason}).`)
  }

  const response = await fetch('https://api.minecraftservices.com/minecraft/profile', {
    headers: { Authorization: `Bearer ${session.accessToken}` },
    redirect: 'error'
  })
  if (!response.ok) throw new Error(`The skin was changed, but Minecraft profile refresh failed (${response.status}).`)
  const profile: unknown = await response.json()
  if (typeof profile !== 'object' || profile === null || !('id' in profile) || !('skins' in profile)) {
    throw new Error('Minecraft returned an invalid profile after changing the skin.')
  }
  const profileId = profile.id
  const skins = profile.skins
  if (
    typeof profileId !== 'string' ||
    profileId.replace(/-/g, '').toLowerCase() !== session.uuid.replace(/-/g, '').toLowerCase() ||
    !Array.isArray(skins)
  ) {
    throw new Error('Minecraft returned an invalid profile after changing the skin.')
  }
  const active = skins.find(
    (candidate): candidate is { state?: unknown; url?: unknown; variant?: unknown } =>
      typeof candidate === 'object' && candidate !== null && 'state' in candidate && candidate.state === 'ACTIVE'
  )
  const skinUrl = active && typeof active.url === 'string' ? active.url : undefined
  if (!skinUrl || !SAFE_SKIN_URL.test(skinUrl)) {
    throw new Error('Minecraft did not return a valid active skin after the update.')
  }
  const activeModel = active?.variant === 'SLIM' ? 'slim' : active?.variant === 'CLASSIC' ? 'classic' : model
  const saved = getSaved()
  if (!saved) throw new AuthError('Sign in to manage your Minecraft skin.', 'expired')
  remember({
    ...saved,
    minecraftAccessToken: session.accessToken,
    minecraftAccessTokenExpiresAt: session.accessTokenExpiresAt,
    skinUrl,
    skinModel: activeModel
  })
  return {
    name: session.name,
    uuid: session.uuid,
    skinUrl,
    skinModel: activeModel
  }
}
