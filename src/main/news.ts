import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { randomBytes } from 'crypto'
import { join } from 'path'

export interface NewsPost {
  id: string
  title: string
  date: string
  author: string
  tag: string
  summary: string
  body: string
  link: string | null
}

export interface NewsFeed {
  version: 1
  lastUpdated: string
  posts: NewsPost[]
}

export interface NewsPostDraft {
  title: string
  tag: string
  summary: string
  body: string
  link?: string
}

const OWNER = 'coocoo-ai'
const REPOSITORY = 'coocoo-ai.github.co'
const BRANCH = 'main'
const FEED_URL = 'https://coocoo-ai.github.io/coocoo-ai.github.co/news.json'
const CONTENTS_URL = `https://api.github.com/repos/${OWNER}/${REPOSITORY}/contents/news.json`
const TOKEN_FILE = () => join(app.getPath('userData'), 'news-github-token.enc')
const API_HEADERS = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'BoltLauncher'
}

function isDevBuild(): boolean {
  return Boolean(process.env['ELECTRON_RENDERER_URL'])
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSafeLink(value: unknown): value is string | null {
  if (value === null) return true
  if (typeof value !== 'string') return false
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

function validateFeed(value: unknown): NewsFeed {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    typeof value.lastUpdated !== 'string' ||
    !Array.isArray(value.posts) ||
    value.posts.length > 500
  ) {
    throw new Error('The news feed has an invalid format.')
  }

  const posts = value.posts.map((entry): NewsPost => {
    if (!isRecord(entry)) throw new Error('The news feed has an invalid post.')
    const post = entry
    const link = post.link
    if (
      typeof post.id !== 'string' ||
      post.id.length > 120 ||
      typeof post.title !== 'string' ||
      !post.title.trim() ||
      post.title.length > 160 ||
      typeof post.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(post.date) ||
      typeof post.author !== 'string' ||
      post.author.length > 80 ||
      typeof post.tag !== 'string' ||
      post.tag.length > 32 ||
      typeof post.summary !== 'string' ||
      post.summary.length > 400 ||
      typeof post.body !== 'string' ||
      post.body.length > 8000 ||
      !isSafeLink(link)
    ) {
      throw new Error('The news feed contains an invalid post.')
    }

    return {
      id: post.id,
      title: post.title,
      date: post.date,
      author: post.author,
      tag: post.tag,
      summary: post.summary,
      body: post.body,
      link
    }
  })

  return { version: 1, lastUpdated: value.lastUpdated, posts }
}

function readToken(): string | null {
  if (!existsSync(TOKEN_FILE())) return null
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure token storage is unavailable on this system.')
  return safeStorage.decryptString(readFileSync(TOKEN_FILE()))
}

function writeToken(token: string): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure token storage is unavailable on this system.')
  writeFileSync(TOKEN_FILE(), safeStorage.encryptString(token))
}

function clearToken(): void {
  try {
    unlinkSync(TOKEN_FILE())
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The news service took too long to respond. Try again.')
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

async function readJsonResponse(response: Response): Promise<unknown> {
  if (!response.ok) {
    let detail = ''
    try {
      const body: unknown = await response.json()
      if (typeof body === 'object' && body !== null && typeof (body as Record<string, unknown>).message === 'string') {
        detail = ` ${(body as Record<string, string>).message}`
      }
    } catch {
      detail = ''
    }
    throw new Error(`GitHub returned ${response.status}.${detail}`)
  }
  return response.json()
}

async function githubRequest(path: string, token: string, init?: RequestInit): Promise<unknown> {
  return readJsonResponse(
    await fetchWithTimeout(`https://api.github.com${path}`, {
      ...init,
      headers: {
        ...API_HEADERS,
        Authorization: `Bearer ${token}`,
        ...init?.headers
      }
    })
  )
}

async function getGithubUser(token: string): Promise<string> {
  const value = await githubRequest('/user', token)
  if (
    typeof value !== 'object' ||
    value === null ||
    typeof (value as Record<string, unknown>).login !== 'string' ||
    !/^[A-Za-z0-9-]{1,39}$/.test((value as Record<string, string>).login)
  ) {
    throw new Error('GitHub did not return a valid account for this token.')
  }
  return (value as Record<string, string>).login
}

function requireDevBuild(): void {
  if (!isDevBuild()) throw new Error('News publishing is only available in development builds.')
}

function requireDraft(value: unknown): NewsPostDraft {
  if (typeof value !== 'object' || value === null) throw new Error('Enter a valid news post.')
  const draft = value as Record<string, unknown>
  const title = typeof draft.title === 'string' ? draft.title.trim() : ''
  const tag = typeof draft.tag === 'string' ? draft.tag.trim() : ''
  const summary = typeof draft.summary === 'string' ? draft.summary.trim() : ''
  const body = typeof draft.body === 'string' ? draft.body.trim() : ''
  const link = typeof draft.link === 'string' ? draft.link.trim() : ''

  if (!title || title.length > 160) throw new Error('The title must be between 1 and 160 characters.')
  if (!['Update', 'Notice', 'Message'].includes(tag)) throw new Error('Choose a valid news category.')
  if (!summary || summary.length > 400) throw new Error('The summary must be between 1 and 400 characters.')
  if (!body || body.length > 8000) throw new Error('The message must be between 1 and 8000 characters.')
  if (link) {
    let parsed: URL
    try {
      parsed = new URL(link)
    } catch {
      throw new Error('The optional link must be a valid HTTPS URL.')
    }
    if (parsed.protocol !== 'https:') throw new Error('The optional link must use HTTPS.')
  }

  return { title, tag, summary, body, ...(link ? { link } : {}) }
}

export async function fetchNews(): Promise<NewsFeed> {
  const response = await fetchWithTimeout(FEED_URL, { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`Could not load news (HTTP ${response.status}).`)
  return validateFeed(await response.json())
}

export async function getNewsPublisher(): Promise<{ connected: boolean; login?: string }> {
  if (!isDevBuild()) return { connected: false }
  const token = readToken()
  if (!token) return { connected: false }
  return { connected: true, login: await getGithubUser(token) }
}

export async function connectNewsPublisher(value: unknown): Promise<{ login: string }> {
  requireDevBuild()
  if (typeof value !== 'string' || value.length < 20 || value.length > 300 || !/^[A-Za-z0-9_]+$/.test(value)) {
    throw new Error('Enter a valid GitHub fine-grained token.')
  }

  if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure token storage is unavailable on this system.')
  const login = await getGithubUser(value)
  const response = await githubRequest(
    `/repos/${OWNER}/${REPOSITORY}/contents/news.json?ref=${BRANCH}`,
    value
  )
  if (typeof response !== 'object' || response === null || typeof (response as Record<string, unknown>).sha !== 'string') {
    throw new Error('This token cannot read the news repository. Check its repository and Contents permissions.')
  }
  writeToken(value)
  return { login }
}

export function disconnectNewsPublisher(): void {
  requireDevBuild()
  clearToken()
}

export async function publishNews(value: unknown): Promise<NewsPost> {
  requireDevBuild()
  const token = readToken()
  if (!token) throw new Error('Connect a GitHub account before publishing.')
  const draft = requireDraft(value)
  const login = await getGithubUser(token)
  const contentsPath = `/repos/${OWNER}/${REPOSITORY}/contents/news.json?ref=${BRANCH}`
  const file = await githubRequest(contentsPath, token)
  if (
    typeof file !== 'object' ||
    file === null ||
    typeof (file as Record<string, unknown>).sha !== 'string' ||
    typeof (file as Record<string, unknown>).content !== 'string'
  ) {
    throw new Error('GitHub returned an invalid news file. Check repository permissions and try again.')
  }

  const contents = file as { sha: string; content: string; encoding?: string }
  if (contents.encoding !== 'base64') throw new Error('GitHub returned an unsupported news file encoding.')
  const current = validateFeed(JSON.parse(Buffer.from(contents.content.replace(/\s/g, ''), 'base64').toString('utf8')))
  const now = new Date()
  const post: NewsPost = {
    id: `${now.toISOString().slice(0, 10)}-${randomBytes(5).toString('hex')}`,
    title: draft.title,
    date: now.toISOString().slice(0, 10),
    author: login,
    tag: draft.tag,
    summary: draft.summary,
    body: draft.body,
    link: draft.link ?? null
  }
  const updated: NewsFeed = {
    version: 1,
    lastUpdated: now.toISOString(),
    posts: [post, ...current.posts]
  }
  const content = Buffer.from(`${JSON.stringify(updated, null, 2)}\n`, 'utf8').toString('base64')
  const putPath = `/repos/${OWNER}/${REPOSITORY}/contents/news.json`
  try {
    await githubRequest(putPath, token, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Add news post: ${draft.title}`,
        content,
        sha: contents.sha,
        branch: BRANCH
      })
    })
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('GitHub returned 409')) {
      throw new Error('The news feed changed while publishing. Refresh the feed and try again.')
    }
    throw error
  }
  return post
}
