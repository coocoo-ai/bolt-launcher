import { getAccount, getFreshIdentityToken, getFreshSession } from './auth/service'

const API_BASE = 'https://api.boltbackend.workers.dev'
const ASSET_PATH = /^\/assets\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)$/i
const MINECRAFT_TEXTURE_URL = /^https:\/\/textures\.minecraft\.net\/texture\/[a-f0-9]{32,128}\/?$/i
const UUID = /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
const MAX_WARDROBE_COSMETICS = 100

export interface EquippedCosmetic {
  id: string
  slot: string
  assetUrl: string
}

export interface OwnedCosmetic extends EquippedCosmetic {
  equipped: boolean
}

export interface MinecraftCape {
  id: string
  name: string
  assetUrl: string
}

export interface MinecraftCapeWardrobe {
  capes: MinecraftCape[]
  equippedCapeId: string | null
}

export type BoltBalance = number

const COSMETIC_ID = /^[a-zA-Z0-9._-]{1,120}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function validateAssetUrl(value: unknown): string {
  if (!isString(value)) throw new Error('Cosmetics service returned an invalid asset URL.')
  if (MINECRAFT_TEXTURE_URL.test(value)) return value.replace(/\/$/, '').toLowerCase()

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('Cosmetics service returned an invalid asset URL.')
  }

  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'api.boltbackend.workers.dev' ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !ASSET_PATH.test(url.pathname)
  ) {
    throw new Error('Cosmetics service returned an unsupported asset URL.')
  }
  return url.toString()
}

function parseEquippedCosmetics(value: unknown, playerUuid: string): EquippedCosmetic[] {
  if (!isRecord(value) || !Array.isArray(value.cosmetics) || value.cosmetics.length > 50) {
    throw new Error('Cosmetics service returned an invalid response.')
  }

  const normalizedUuid = playerUuid.replace(/-/g, '').toLowerCase()
  const cosmetics: EquippedCosmetic[] = []
  for (const entry of value.cosmetics) {
    if (!isRecord(entry)) throw new Error('Cosmetics service returned an invalid cosmetic.')
    if (!isString(entry.player_uuid) || !UUID.test(entry.player_uuid)) {
      throw new Error('Cosmetics service returned an invalid player ID.')
    }
    if (entry.player_uuid.replace(/-/g, '').toLowerCase() !== normalizedUuid) continue
    if (!isString(entry.slot) || !isString(entry.cosmetic_id) || !COSMETIC_ID.test(entry.cosmetic_id)) {
      throw new Error('Cosmetics service returned invalid cosmetic details.')
    }
    if (entry.slot !== 'cape' && entry.slot !== 'wings' && entry.slot !== 'pet') continue
    cosmetics.push({
      id: entry.cosmetic_id,
      slot: entry.slot,
      assetUrl: validateAssetUrl(entry.asset_url)
    })
  }
  return cosmetics
}

function parseWardrobe(value: unknown): OwnedCosmetic[] {
  if (
    !isRecord(value) ||
    !Array.isArray(value.cosmetics) ||
    value.cosmetics.length > MAX_WARDROBE_COSMETICS
  ) {
    throw new Error('Cosmetics service returned an invalid wardrobe.')
  }

  return value.cosmetics.map((entry) => {
    if (
      !isRecord(entry) ||
      !isString(entry.cosmetic_id) ||
      !COSMETIC_ID.test(entry.cosmetic_id) ||
      !isString(entry.slot) ||
      !/^[a-zA-Z0-9_-]{1,40}$/.test(entry.slot) ||
      (entry.equipped !== true && entry.equipped !== false && entry.equipped !== 0 && entry.equipped !== 1)
    ) {
      throw new Error('Cosmetics service returned invalid wardrobe details.')
    }

    return {
      id: entry.cosmetic_id,
      slot: entry.slot,
      assetUrl: validateAssetUrl(entry.asset_url),
      equipped: entry.equipped === true || entry.equipped === 1
    }
  })
}

async function authenticatedRequest(
  path: string,
  identityToken: string,
  body?: Record<string, string>,
  acceptedErrorStatus?: number,
  timeoutMs = 10_000
): Promise<unknown> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let response: Response
    try {
      const headers = new Headers({
        Accept: 'application/json',
        Authorization: `Bearer ${identityToken}`
      })
      if (body) headers.set('Content-Type', 'application/json')
      response = await fetch(new URL(path, API_BASE), {
        method: body ? 'POST' : 'GET',
        headers,
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
        redirect: 'error'
      })
    } catch (error) {
      if (controller.signal.aborted) throw new Error('Cosmetics service took too long to respond.')
      throw error
    }

    let result: unknown
    try {
      result = await response.json()
    } catch {
      if (!response.ok) throw new Error(`Cosmetics service returned HTTP ${response.status}.`)
      throw new Error('Cosmetics service returned invalid JSON.')
    }
    if (!response.ok && response.status !== acceptedErrorStatus) {
      if (isRecord(result) && isString(result.error)) {
        throw new Error(result.error)
      }
      throw new Error(`Cosmetics service returned HTTP ${response.status}.`)
    }
    return result
  } finally {
    clearTimeout(timeout)
  }
}

let linkedIdentityToken: string | null = null
let linkingIdentityToken: string | null = null
let identityLinkPromise: Promise<void> | null = null
let verifierWarmupPromise: Promise<void> | null = null

export function warmCosmeticsVerifier(): Promise<void> {
  if (verifierWarmupPromise) return verifierWarmupPromise

  const pending = (async () => {
    const identityToken = await getFreshIdentityToken()
    const result = await authenticatedRequest(
      '/v1/cosmetics/warmup',
      identityToken,
      undefined,
      undefined,
      90_000
    )
    if (!isRecord(result) || result.ok !== true) {
      throw new Error('Cosmetics verifier warm-up returned an invalid response.')
    }
  })()
  verifierWarmupPromise = pending

  return pending.finally(() => {
    if (verifierWarmupPromise === pending) verifierWarmupPromise = null
  })
}

async function ensureMinecraftIdentityLinked(
  identityToken: string,
  minecraftAccessToken?: string
): Promise<void> {
  if (linkedIdentityToken === identityToken) return
  if (linkingIdentityToken === identityToken && identityLinkPromise) return identityLinkPromise

  const pending = (async () => {
    const existing = await authenticatedRequest('/v1/cosmetics/link', identityToken, undefined, 404)
    if (
      isRecord(existing) &&
      existing.ok === true &&
      isString(existing.player_uuid) &&
      UUID.test(existing.player_uuid)
    ) {
      linkedIdentityToken = identityToken
      return
    }
    if (!isRecord(existing) || existing.error !== 'Minecraft account is not linked.') {
      throw new Error('Cosmetics service returned an invalid account-link status.')
    }

    await warmCosmeticsVerifier()
    const accessToken = minecraftAccessToken ?? (await getFreshSession()).accessToken
    const result = await authenticatedRequest(
      '/v1/cosmetics/link',
      identityToken,
      { minecraft_access_token: accessToken },
      undefined,
      90_000
    )
    if (!isRecord(result) || result.ok !== true || !isString(result.player_uuid) || !UUID.test(result.player_uuid)) {
      throw new Error('Cosmetics service returned an invalid account-link response.')
    }
    linkedIdentityToken = identityToken
  })()
  linkingIdentityToken = identityToken
  identityLinkPromise = pending
  try {
    await pending
  } finally {
    if (identityLinkPromise === pending) {
      identityLinkPromise = null
      linkingIdentityToken = null
    }
  }
}

async function authenticatedCosmeticsRequest(
  path: string,
  body?: Record<string, string>
): Promise<unknown> {
  const session = await getFreshSession()
  if (!UUID.test(session.uuid)) throw new Error('The signed-in Minecraft account has an invalid ID.')
  const identityToken = await getFreshIdentityToken()
  await ensureMinecraftIdentityLinked(identityToken, session.accessToken)
  return authenticatedRequest(path, identityToken, body)
}

export async function fetchCosmeticWardrobe(): Promise<OwnedCosmetic[]> {
  return parseWardrobe(await authenticatedCosmeticsRequest('/v1/cosmetics/wardrobe'))
}

function minecraftCapeName(alias: string | undefined, index: number): string {
  if (!alias) return `Minecraft Cape ${index + 1}`
  return alias
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

export async function fetchMinecraftCapeWardrobe(): Promise<MinecraftCapeWardrobe> {
  const session = await getFreshSession()
  if (!UUID.test(session.uuid)) throw new Error('The signed-in Minecraft account has an invalid ID.')
  const identityToken = await getFreshIdentityToken()
  await ensureMinecraftIdentityLinked(identityToken, session.accessToken)

  let selected: unknown = await authenticatedRequest('/v1/cosmetics/minecraft-cape', identityToken)
  if (isRecord(selected) && selected.refresh_required === true) {
    await authenticatedRequest(
      '/v1/cosmetics/minecraft-cape/refresh',
      identityToken,
      { minecraft_access_token: session.accessToken },
      undefined,
      90_000
    )
    selected = await authenticatedRequest('/v1/cosmetics/minecraft-cape', identityToken)
  }
  if (
    !isRecord(selected) ||
    !Array.isArray(selected.capes) ||
    selected.capes.length > 100 ||
    !(selected.cape_id === null || isString(selected.cape_id))
  ) {
    throw new Error('Cosmetics service returned an invalid Minecraft cape selection.')
  }
  const capes: MinecraftCape[] = selected.capes.map((entry, index) => {
    if (
      !isRecord(entry) ||
      !isString(entry.cape_id) ||
      !UUID.test(entry.cape_id) ||
      !isString(entry.alias) ||
      !isString(entry.asset_url) ||
      !MINECRAFT_TEXTURE_URL.test(entry.asset_url)
    ) {
      throw new Error('Cosmetics service returned invalid Minecraft cape details.')
    }
    return {
      id: entry.cape_id.toLowerCase(),
      name: minecraftCapeName(entry.alias || undefined, index),
      assetUrl: entry.asset_url.replace(/\/$/, '').toLowerCase()
    }
  })
  const selectedCapeId = selected.cape_id
  const equippedCapeId = isString(selectedCapeId)
    ? capes.find((cape) => cape.id === selectedCapeId.toLowerCase())?.id ?? null
    : null
  return { capes, equippedCapeId }
}

export async function setMinecraftCape(cape: MinecraftCape | null): Promise<void> {
  const identityToken = await getFreshIdentityToken()
  await ensureMinecraftIdentityLinked(identityToken)
  const result = await authenticatedRequest('/v1/cosmetics/minecraft-cape', identityToken, {
    action: cape ? 'equip' : 'unequip',
    ...(cape ? { cape_id: cape.id, asset_url: cape.assetUrl } : {}),
  })
  if (!isRecord(result) || result.ok !== true) {
    throw new Error('Cosmetics service returned an invalid Minecraft cape update response.')
  }
}

export async function fetchBoltBalance(): Promise<BoltBalance> {
  const result = await authenticatedCosmeticsRequest('/v1/cosmetics/balance')
  if (
    !isRecord(result) ||
    typeof result.bolts !== 'number' ||
    !Number.isSafeInteger(result.bolts) ||
    result.bolts < 0
  ) {
    throw new Error('Cosmetics service returned an invalid Bolts balance.')
  }
  return result.bolts
}

async function updateEquippedCosmetic(action: 'equip' | 'unequip', cosmeticId: string): Promise<void> {
  if (!COSMETIC_ID.test(cosmeticId)) throw new Error('Invalid cosmetic ID.')
  const result = await authenticatedCosmeticsRequest(`/v1/cosmetics/${action}`, {
    cosmetic_id: cosmeticId
  })
  if (!isRecord(result) || result.ok !== true) {
    throw new Error('Cosmetics service returned an invalid update response.')
  }
}

export function equipCosmetic(cosmeticId: string): Promise<void> {
  return updateEquippedCosmetic('equip', cosmeticId)
}

export function unequipCosmetic(cosmeticId: string): Promise<void> {
  return updateEquippedCosmetic('unequip', cosmeticId)
}

export async function fetchEquippedCosmetics(): Promise<EquippedCosmetic[]> {
  const account = await getAccount()
  if (!account) throw new Error('Sign in with your Minecraft account to view cosmetics.')
  if (!UUID.test(account.uuid)) throw new Error('The signed-in Minecraft account has an invalid ID.')

  const url = new URL('/v1/cosmetics/equipped', API_BASE)
  url.searchParams.set('uuids', account.uuid)
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)
  try {
    let response: Response
    try {
      response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
        redirect: 'error'
      })
    } catch (error) {
      if (controller.signal.aborted) throw new Error('Cosmetics service took too long to respond.')
      throw error
    }

    if (!response.ok) throw new Error(`Cosmetics service returned HTTP ${response.status}.`)
    let body: unknown
    try {
      body = await response.json()
    } catch {
      throw new Error('Cosmetics service returned invalid JSON.')
    }
    return parseEquippedCosmetics(body, account.uuid)
  } finally {
    clearTimeout(timeout)
  }
}
