import { timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'

const secret = process.env.MINECRAFT_VERIFIER_SECRET
const port = Number(process.env.PORT || 3000)
const maxBodyBytes = 8192
const uuidPattern = /^[0-9a-f]{32}$/i
const capeIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const capePathPattern = /^\/texture\/[a-f0-9]{32,128}\/?$/i

if (!secret || Buffer.byteLength(secret) < 32) {
  throw new Error('MINECRAFT_VERIFIER_SECRET must contain at least 32 bytes.')
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port.')
}

function sendJson(response, status, value, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  })
  response.end(JSON.stringify(value))
}

function isAuthorized(request) {
  const authorization = request.headers.authorization
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return false

  const provided = Buffer.from(authorization.slice('Bearer '.length))
  const expected = Buffer.from(secret)
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

function safeCapeTextureUrl(value) {
  if (typeof value !== 'string') return null
  let url
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.hostname !== 'textures.minecraft.net' ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !capePathPattern.test(url.pathname)
  ) {
    return null
  }
  return `https://textures.minecraft.net${url.pathname.replace(/\/$/, '').toLowerCase()}`
}

async function readJson(request) {
  const declaredLength = Number(request.headers['content-length'] || 0)
  if (declaredLength > maxBodyBytes) return null

  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > maxBodyBytes) return null
    chunks.push(chunk)
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
}

async function verifyMinecraftToken(accessToken) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)

  let response
  try {
    response = await fetch('https://api.minecraftservices.com/minecraft/profile', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json'
      },
      redirect: 'error',
      signal: controller.signal
    })
  } catch {
    console.warn('Minecraft profile verification request could not reach Minecraft.')
    return { status: 502, body: { error: 'Could not reach Minecraft account verification.' } }
  } finally {
    clearTimeout(timeout)
  }

  if (response.status === 401) {
    return { status: 401, body: { error: 'The Minecraft session expired. Sign in again.' } }
  }
  if (response.status === 403) {
    console.warn('Minecraft profile verification was forbidden from the verifier (HTTP 403).')
    return {
      status: 502,
      body: { error: 'Minecraft refused the account verification request (HTTP 403).' }
    }
  }
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after'))
    const retrySeconds =
      Number.isInteger(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 3600) : 60
    return {
      status: 503,
      body: { error: 'Minecraft account verification is temporarily rate-limited.' },
      headers: { 'Retry-After': String(retrySeconds) }
    }
  }
  if (!response.ok) {
    console.warn(`Minecraft profile verification returned HTTP ${response.status}.`)
    return { status: 502, body: { error: 'Minecraft profile verification failed.' } }
  }

  let profile
  try {
    profile = await response.json()
  } catch {
    return { status: 502, body: { error: 'Minecraft returned an invalid profile.' } }
  }
  if (!profile || typeof profile.id !== 'string' || !uuidPattern.test(profile.id)) {
    return { status: 502, body: { error: 'Minecraft returned an invalid profile.' } }
  }

  const capes = []
  if (Array.isArray(profile.capes)) {
    for (const cape of profile.capes) {
      if (!cape || typeof cape.id !== 'string' || !capeIdPattern.test(cape.id)) continue
      const assetUrl = safeCapeTextureUrl(cape.url)
      if (!assetUrl || capes.length >= 100) continue
      capes.push({
        cape_id: cape.id.toLowerCase(),
        alias: typeof cape.alias === 'string' ? cape.alias.slice(0, 80) : '',
        asset_url: assetUrl
      })
    }
  }

  return {
    status: 200,
    body: { player_uuid: profile.id.toLowerCase(), capes }
  }
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url || '/', 'http://localhost')

  if (request.method === 'GET' && url.pathname === '/health') {
    return sendJson(response, 200, { ok: true })
  }
  if (request.method !== 'POST' || (url.pathname !== '/verify' && url.pathname !== '/verify-capes')) {
    return sendJson(response, 404, { error: 'Not found.' })
  }
  if (!isAuthorized(request)) {
    return sendJson(response, 403, { error: 'Verifier authentication failed.' })
  }
  if (!(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    return sendJson(response, 415, { error: 'Send the verification request as JSON.' })
  }

  let body
  try {
    body = await readJson(request)
  } catch {
    return sendJson(response, 400, { error: 'Could not read the verification request.' })
  }
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    typeof body.access_token !== 'string' ||
    body.access_token.length < 16 ||
    body.access_token.length > 4096 ||
    /\s/.test(body.access_token)
  ) {
    return sendJson(response, 400, { error: 'Provide a valid Minecraft access token.' })
  }

  const result = await verifyMinecraftToken(body.access_token)
  return sendJson(response, result.status, result.body, result.headers)
})

server.listen(port, '0.0.0.0', () => {
  console.info(`Minecraft verifier listening on port ${port}.`)
})
