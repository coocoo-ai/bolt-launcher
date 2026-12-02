import { useEffect, useRef, useState } from 'react'
import { fullDate, timeAgo } from '../time'
import { ModIcon } from './ModIcon'

interface Props {
  mcVersion: string
  canAdd: boolean
  isAdded: (hit: ModSearchHit) => boolean
  onAdd: (hit: ModSearchHit) => void
  onSelect: (hit: ModSearchHit) => void
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

// Searches Modrinth for Fabric mods that work with one Minecraft version.
// With nothing typed, it shows the most downloaded mods to browse.
export function ModSearch({ mcVersion, canAdd, isAdded, onAdd, onSelect }: Props) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<ModSearchHit[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)

  async function run(text: string, offset: number) {
    const id = ++latest.current
    setLoading(true)
    setError(null)
    const result = await window.launcher.mods.search({ query: text, mcVersion, offset })
    if (id !== latest.current) return // a newer search has started, ignore this one
    setLoading(false)
    if (!result.ok) {
      setError(result.error)
      if (offset === 0) {
        setHits([])
        setTotal(0)
      }
      return
    }
    setHits((prev) => (offset === 0 ? result.hits : [...prev, ...result.hits]))
    setTotal(result.total)
  }

  // Search shortly after the person stops typing.
  useEffect(() => {
    const timer = setTimeout(() => run(query, 0), query ? 350 : 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, mcVersion])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <label htmlFor="mod-search" className="shrink-0 text-sm text-mute">
        Search Modrinth
      </label>
      <input
        id="mod-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search for a mod"
        className="mt-1.5 w-full shrink-0 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-snow placeholder:text-mute hover:border-mute"
      />
      <p className="mt-2 shrink-0 text-sm text-mute">
        Showing Fabric mods for Minecraft {mcVersion}. Mods they need are added automatically when you play.
      </p>

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto rounded-xl border border-line">
        {error ? (
          <div className="p-4 text-sm">
            <p className="text-snow">{error}</p>
            <button onClick={() => run(query, 0)} className="mt-2 text-snow underline underline-offset-4 hover:text-accent">
              Try again
            </button>
          </div>
        ) : hits.length === 0 ? (
          <p className="p-4 text-sm text-mute">{loading ? 'Searching…' : `No mods found for Minecraft ${mcVersion} on Fabric.`}</p>
        ) : (
          <ul>
            {hits.map((hit) => {
              const added = isAdded(hit)
              return (
                <li key={hit.id} className="flex items-center gap-4 border-b border-line p-4 last:border-b-0">
                  <ModIcon name={hit.title} url={hit.iconUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base">
                      <button
                        onClick={() => onSelect(hit)}
                        className="font-medium text-snow transition-colors hover:text-accent"
                      >
                        {hit.title}
                      </button>
                      <span className="ml-2 text-mute">by {hit.author}</span>
                    </p>
                    <p className="truncate text-sm text-mute">{hit.description}</p>
                  </div>
                  <div className="hidden shrink-0 text-right text-sm text-mute sm:block">
                    <p>{compact.format(hit.downloads)} downloads</p>
                    {hit.updated && (
                      <p title={fullDate(hit.updated)}>Updated {timeAgo(hit.updated)}</p>
                    )}
                  </div>
                  <button
                    onClick={() => onAdd(hit)}
                    disabled={added || !canAdd}
                    className="w-20 shrink-0 rounded-lg border border-line px-3 py-2 text-sm font-medium text-snow transition-colors hover:border-mute disabled:border-transparent disabled:text-mute"
                  >
                    {added ? 'Added' : 'Add'}
                  </button>
                </li>
              )
            })}
            {hits.length < total && (
              <li className="p-3">
                <button
                  onClick={() => run(query, hits.length)}
                  disabled={loading}
                  className="w-full rounded-lg border border-line py-2 text-sm font-medium text-snow transition-colors hover:border-mute disabled:opacity-60"
                >
                  {loading ? 'Loading…' : 'Show more'}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
