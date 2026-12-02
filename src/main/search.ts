import { API, USER_AGENT } from './game/mods'

export interface ModHit {
  id: string
  slug: string
  title: string
  author: string
  description: string
  downloads: number
  iconUrl: string | null
  // When the project was last changed, as a date string
  updated: string
}

export interface SearchRequest {
  query: string
  mcVersion: string
  offset: number
}

export interface ModVersionInfo {
  id: string
  versionNumber: string
  name: string
  versionType: 'release' | 'beta' | 'alpha'
  datePublished: string
}

export async function getModIcons(projects: string[]): Promise<Record<string, string>> {
  const uniqueProjects = [...new Set(projects)]
  if (
    uniqueProjects.length > 100 ||
    uniqueProjects.some((project) => !/^[a-zA-Z0-9_-]{2,64}$/.test(project))
  ) {
    throw new Error('Invalid mod icon request.')
  }
  if (uniqueProjects.length === 0) return {}

  const response = await fetch(`${API}/projects?ids=${encodeURIComponent(JSON.stringify(uniqueProjects))}`, {
    headers: { 'User-Agent': USER_AGENT }
  })
  if (!response.ok) throw new Error(`Could not load mod icons (${response.status}).`)
  const projectsData = (await response.json()) as Array<{
    id?: unknown
    slug?: unknown
    icon_url?: unknown
  }>
  const requested = new Set(uniqueProjects)
  const icons: Record<string, string> = {}

  for (const project of projectsData) {
    if (
      typeof project.icon_url !== 'string' ||
      !project.icon_url.startsWith('https://cdn.modrinth.com/')
    ) {
      continue
    }
    if (typeof project.id === 'string' && requested.has(project.id)) icons[project.id] = project.icon_url
    if (typeof project.slug === 'string' && requested.has(project.slug)) icons[project.slug] = project.icon_url
  }
  return icons
}

const PAGE_SIZE = 20
const VERSION_PAGE_SIZE = 100
const SAFE_VERSION = /^[a-zA-Z0-9._-]+$/

// Searches Modrinth for client-usable Fabric mods that support one Minecraft version.
// With no search text it lists the most downloaded mods, so there is always something to browse.
export async function searchMods(req: SearchRequest): Promise<{ hits: ModHit[]; total: number }> {
  const query = typeof req?.query === 'string' ? req.query.trim().slice(0, 100) : ''
  const offset = Number.isInteger(req?.offset) && req.offset >= 0 && req.offset <= 1000 ? req.offset : 0
  if (typeof req?.mcVersion !== 'string' || !SAFE_VERSION.test(req.mcVersion)) throw new Error('Invalid version.')

  // Outer list = AND, inner list = OR.
  const facets = [
    ['project_type:mod'],
    ['categories:fabric'],
    [`versions:${req.mcVersion}`],
    ['client_side:required', 'client_side:optional']
  ]
  const url =
    `${API}/search?query=${encodeURIComponent(query)}` +
    `&facets=${encodeURIComponent(JSON.stringify(facets))}` +
    `&index=${query ? 'relevance' : 'downloads'}&limit=${PAGE_SIZE}&offset=${offset}`

  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
  if (!res.ok) throw new Error(`Modrinth search failed (${res.status}).`)
  const data = (await res.json()) as { hits: any[]; total_hits: number }

  return {
    total: data.total_hits ?? 0,
    hits: (data.hits ?? []).map((h) => ({
      id: String(h.project_id),
      slug: String(h.slug ?? h.project_id),
      title: String(h.title ?? ''),
      author: String(h.author ?? ''),
      description: String(h.description ?? ''),
      downloads: Number(h.downloads) || 0,
      updated: typeof h.date_modified === 'string' ? h.date_modified : '',
      // Only icons from Modrinth's own image host are passed on to the UI.
      iconUrl: typeof h.icon_url === 'string' && h.icon_url.startsWith('https://cdn.modrinth.com/') ? h.icon_url : null
    }))
  }
}

export async function getModDetails(
  projectId: string,
  mcVersion: string
): Promise<{ title: string; description: string; versions: ModVersionInfo[] }> {
  if (!/^[a-zA-Z0-9_-]{2,64}$/.test(projectId) || !SAFE_VERSION.test(mcVersion)) {
    throw new Error('Invalid mod details request.')
  }

  const projectResponse = await fetch(`${API}/project/${encodeURIComponent(projectId)}`, {
    headers: { 'User-Agent': USER_AGENT }
  })
  if (!projectResponse.ok) throw new Error(`Could not load mod details (${projectResponse.status}).`)
  const project = (await projectResponse.json()) as { title?: unknown; body?: unknown; description?: unknown }
  const title = typeof project.title === 'string' ? project.title.slice(0, 120) : 'Mod details'
  const description =
    typeof project.body === 'string' && project.body.trim()
      ? project.body.slice(0, 200_000)
      : typeof project.description === 'string'
        ? project.description.slice(0, 200_000)
        : ''

  const versions: ModVersionInfo[] = []
  for (let offset = 0; ; offset += VERSION_PAGE_SIZE) {
    if (offset > 10_000) throw new Error('This mod has too many versions to display.')
    const query =
      `loaders=${encodeURIComponent('["fabric"]')}` +
      `&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}` +
      `&limit=${VERSION_PAGE_SIZE}&offset=${offset}`
    const response = await fetch(`${API}/project/${encodeURIComponent(projectId)}/version?${query}`, {
      headers: { 'User-Agent': USER_AGENT }
    })
    if (!response.ok) throw new Error(`Could not load mod versions (${response.status}).`)
    const page = (await response.json()) as Array<{
      id?: unknown
      version_number?: unknown
      name?: unknown
      version_type?: unknown
      date_published?: unknown
    }>
    for (const version of page) {
      if (
        typeof version.id !== 'string' ||
        typeof version.version_number !== 'string' ||
        !['release', 'beta', 'alpha'].includes(String(version.version_type))
      ) {
        continue
      }
      versions.push({
        id: version.id,
        versionNumber: version.version_number.slice(0, 80),
        name: typeof version.name === 'string' ? version.name.slice(0, 120) : '',
        versionType: version.version_type as ModVersionInfo['versionType'],
        datePublished: typeof version.date_published === 'string' ? version.date_published : ''
      })
    }
    if (page.length < VERSION_PAGE_SIZE) break
  }
  return { title, description, versions }
}
