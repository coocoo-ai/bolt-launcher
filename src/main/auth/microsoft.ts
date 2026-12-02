import { MS_CLIENT_ID } from './config'

// Microsoft sign-in for Minecraft, step by step:
//   1. Device code: the player enters a short code on a Microsoft page
//   2. Microsoft token  ->  3. Xbox Live token  ->  4. XSTS token
//   5. Minecraft token  ->  6. Minecraft profile (name and UUID)

const MS_BASE = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
const MINECRAFT_SCOPE = 'XboxLive.signin offline_access'
const SCOPE = `${MINECRAFT_SCOPE} openid profile`

export interface DeviceCode {
  userCode: string
  verificationUri: string
  expiresIn: number
}

export interface MsTokens {
  accessToken: string
  refreshToken: string
  idToken?: string
  idTokenExpiresAt?: number
}

export interface Session {
  accessToken: string // Minecraft token, lasts about a day
  accessTokenExpiresAt: number
  name: string
  uuid: string
  skinUrl?: string
  skinModel?: 'slim' | 'classic'
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly code?: 'expired' | 'rate_limited',
    readonly retryAfterSeconds?: number
  ) {
    super(message)
    this.name = 'AuthError'
  }
}

function abortError(): Error {
  const e = new Error('Cancelled')
  e.name = 'AbortError'
  return e
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = Record<string, any>

async function postForm(url: string, body: Record<string, string>, signal?: AbortSignal) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
    signal
  })
  return { res, data: (await res.json().catch(() => ({}))) as Data }
}

async function postJson(url: string, body: unknown, signal?: AbortSignal) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
    signal
  })
  return { res, data: (await res.json().catch(() => ({}))) as Data }
}

function checkClientId(): void {
  if (!MS_CLIENT_ID || MS_CLIENT_ID.startsWith('PASTE')) {
    throw new AuthError('Add your Azure client ID to src/main/auth/config.ts first.')
  }
}

function identityTokenExpiration(token: string): number | undefined {
  const payload = token.split('.')[1]
  if (!payload) return undefined
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: unknown }
    return typeof claims.exp === 'number' && Number.isFinite(claims.exp) ? claims.exp * 1000 : undefined
  } catch {
    return undefined
  }
}

// Step 1: ask Microsoft for a code the player will type in their browser.
export async function requestDeviceCode(signal?: AbortSignal) {
  checkClientId()
  const { res, data } = await postForm(`${MS_BASE}/devicecode`, { client_id: MS_CLIENT_ID, scope: SCOPE }, signal)
  if (!res.ok) {
    if (data.error === 'invalid_client' || data.error === 'unauthorized_client') {
      throw new AuthError(
        'Microsoft rejected the client ID. In Azure, open Authentication and turn on "Allow public client flows".'
      )
    }
    throw new AuthError(`Microsoft sign-in could not start (${data.error ?? res.status}).`)
  }
  return {
    deviceCode: data.device_code as string,
    interval: (data.interval ?? 5) as number,
    info: {
      userCode: data.user_code as string,
      verificationUri: data.verification_uri as string,
      expiresIn: (data.expires_in ?? 900) as number
    } satisfies DeviceCode
  }
}

// Step 2: wait until the player finishes on the Microsoft page.
export async function pollForToken(
  deviceCode: string,
  interval: number,
  expiresIn: number,
  signal?: AbortSignal
): Promise<MsTokens> {
  const deadline = Date.now() + expiresIn * 1000
  let wait = interval
  while (Date.now() < deadline) {
    await sleep(wait * 1000, signal)
    const { data } = await postForm(
      `${MS_BASE}/token`,
      {
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        client_id: MS_CLIENT_ID,
        device_code: deviceCode
      },
      signal
    )
    if (data.access_token) {
      const idToken = typeof data.id_token === 'string' ? data.id_token : undefined
      const idTokenExpiresAt = idToken ? identityTokenExpiration(idToken) : undefined
      return {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        ...(idToken ? { idToken } : {}),
        ...(idTokenExpiresAt ? { idTokenExpiresAt } : {})
      }
    }
    if (data.error === 'authorization_pending') continue
    if (data.error === 'slow_down') {
      wait += 5
      continue
    }
    if (data.error === 'authorization_declined') throw new AuthError('Sign-in was cancelled on the Microsoft page.')
    throw new AuthError(`Microsoft sign-in failed (${data.error ?? 'unknown error'}).`)
  }
  throw new AuthError('The code expired. Try again.')
}

// Used later at launch time, so players stay signed in without typing a code again.
export async function refreshMsTokens(refreshToken: string, signal?: AbortSignal): Promise<MsTokens> {
  checkClientId()
  const refresh = (scope: string) =>
    postForm(
      `${MS_BASE}/token`,
      { grant_type: 'refresh_token', client_id: MS_CLIENT_ID, refresh_token: refreshToken, scope },
      signal
    )
  let result = await refresh(SCOPE)
  if (!result.res.ok && result.data.error === 'invalid_scope') {
    result = await refresh(MINECRAFT_SCOPE)
  }
  const { res, data } = result
  if (!res.ok || !data.access_token) {
    if (data.error === 'invalid_grant') {
      throw new AuthError('Your sign-in expired. Please sign in again.', 'expired')
    }
    throw new AuthError(`Could not refresh your sign-in (${data.error ?? res.status}).`)
  }
  // Microsoft rotates refresh tokens, so always keep the newest one.
  const idToken = typeof data.id_token === 'string' ? data.id_token : undefined
  const idTokenExpiresAt = idToken ? identityTokenExpiration(idToken) : undefined
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? refreshToken,
    ...(idToken ? { idToken } : {}),
    ...(idTokenExpiresAt ? { idTokenExpiresAt } : {})
  }
}

function xstsMessage(code: number | undefined): string {
  switch (code) {
    case 2148916233:
      return 'This Microsoft account has no Xbox profile yet. Sign in once at minecraft.net to create one, then try again.'
    case 2148916235:
      return 'Xbox services are not available in your country.'
    case 2148916238:
      return 'This is a child account. An adult needs to add it to a Microsoft family group first.'
    default:
      return `Xbox sign-in failed${code ? ` (code ${code})` : ''}.`
  }
}

// Steps 3 to 6: turn the Microsoft token into a Minecraft session.
export async function exchangeForMinecraft(msAccessToken: string, signal?: AbortSignal): Promise<Session> {
  const xbl = await postJson(
    'https://user.auth.xboxlive.com/user/authenticate',
    {
      Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${msAccessToken}` },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT'
    },
    signal
  )
  if (!xbl.res.ok) throw new AuthError('Xbox sign-in failed. Try again in a moment.')
  const userHash = xbl.data.DisplayClaims?.xui?.[0]?.uhs as string | undefined
  if (!userHash) throw new AuthError('Xbox sign-in returned an unexpected response.')

  const xsts = await postJson(
    'https://xsts.auth.xboxlive.com/xsts/authorize',
    {
      Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.data.Token] },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT'
    },
    signal
  )
  if (!xsts.res.ok) throw new AuthError(xstsMessage(xsts.data.XErr))

  const login = await postJson(
    'https://api.minecraftservices.com/authentication/login_with_xbox',
    { identityToken: `XBL3.0 x=${userHash};${xsts.data.Token}` },
    signal
  )
  if (login.res.status === 403) {
    throw new AuthError(
      "Minecraft rejected this launcher's app ID. It needs Mojang's approval first. The README explains how to request it."
    )
  }
  if (login.res.status === 429) {
    const headerDelay = Number(login.res.headers.get('retry-after'))
    const retryAfterSeconds =
      Number.isFinite(headerDelay) && headerDelay > 0 ? Math.min(headerDelay, 3600) : 60
    throw new AuthError(
      `Minecraft is temporarily rate-limiting sign-in. Try again in about ${retryAfterSeconds} seconds.`,
      'rate_limited',
      retryAfterSeconds
    )
  }
  if (!login.res.ok || !login.data.access_token) {
    throw new AuthError(`Minecraft sign-in failed (${login.res.status}).`)
  }
  const accessToken = login.data.access_token as string
  const expiresIn =
    typeof login.data.expires_in === 'number' && login.data.expires_in > 300
      ? Math.min(login.data.expires_in, 24 * 60 * 60)
      : 20 * 60 * 60

  const profileRes = await fetch('https://api.minecraftservices.com/minecraft/profile', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal
  })
  if (profileRes.status === 404) {
    throw new AuthError('This Microsoft account does not own Minecraft: Java Edition.')
  }
  if (!profileRes.ok) throw new AuthError(`Could not load your Minecraft profile (${profileRes.status}).`)
  const profile = (await profileRes.json()) as {
    id: string
    name: string
    skins?: Array<{ state?: string; url: string; variant?: string }>
  }
  const skin =
    profile.skins?.find((candidate) => candidate.state === 'ACTIVE') ?? profile.skins?.[0]
  const skinHash =
    typeof skin?.url === 'string'
      ? /^https?:\/\/textures\.minecraft\.net\/texture\/([a-f0-9]{32,128})\/?$/i.exec(skin.url)?.[1]
      : undefined
  const skinUrl = skinHash ? `https://textures.minecraft.net/texture/${skinHash}` : undefined
  const variant = typeof skin?.variant === 'string' ? skin.variant.toUpperCase() : undefined
  const skinModel = variant === 'SLIM' ? 'slim' : variant === 'CLASSIC' ? 'classic' : undefined
  return {
    accessToken,
    accessTokenExpiresAt: Date.now() + (expiresIn - 5 * 60) * 1000,
    name: profile.name,
    uuid: profile.id,
    ...(skinUrl ? { skinUrl } : {}),
    ...(skinModel ? { skinModel } : {})
  }
}
