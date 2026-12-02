import { useEffect, useState } from 'react'
import { APP_NAME, APP_TAGLINE } from '../data/app'
import type { GameState } from '../data/game'
import { profileLabel, type Profile } from '../data/profiles'

interface Props {
  selected: Profile
  canPlay: boolean
  game: GameState
  onPlay: (id: string) => void
  onRequestSignIn: () => void
  onOpenProfiles: () => void
  onOpenNews: () => void
}

function SteamGear({ x, y, radius, reverse = false }: { x: number; y: number; radius: number; reverse?: boolean }) {
  const scale = radius / 40
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className={reverse ? 'scene-gear scene-gear-reverse' : 'scene-gear'}>
        {Array.from({ length: 8 }, (_, index) => (
          <rect
            key={index}
            x="-5"
            y="-41"
            width="10"
            height="14"
            rx="1"
            transform={`rotate(${index * 45})`}
            fill="#a7773e"
          />
        ))}
        <circle r="32" fill="#302719" stroke="#b48b4e" strokeWidth="2" />
        <circle r="26" fill="none" stroke="#71562f" strokeWidth="1.5" />
        <path d="M0-24v13m0 22v13m-24-24h13m22 0h13M-17-17l9 9m16 16 9 9m0-34-9 9m-16 16-9 9" stroke="#9e7945" strokeWidth="3" />
        <circle r="10" fill="#171510" stroke="#d7b36a" strokeWidth="2" />
        <circle r="3" fill="#d7b36a" />
      </g>
    </g>
  )
}

function WorkshopAnimation() {
  return (
    <div className="relative z-10 mb-2 h-[clamp(5rem,18vh,9rem)] w-full max-w-[44rem]" aria-hidden="true">
      <svg viewBox="0 0 720 230" className="h-full w-full overflow-hidden">
        <defs>
          <linearGradient id="grass-top" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#82934e" />
            <stop offset="1" stopColor="#596638" />
          </linearGradient>
          <linearGradient id="dirt-face" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#725331" />
            <stop offset="1" stopColor="#473320" />
          </linearGradient>
          <radialGradient id="workshop-glow">
            <stop offset="0" stopColor="#bc833b" stopOpacity=".2" />
            <stop offset="1" stopColor="#bc833b" stopOpacity="0" />
          </radialGradient>
        </defs>

        <ellipse cx="360" cy="155" rx="250" ry="62" fill="url(#workshop-glow)" className="scene-glow" />
        <path d="M170 146h34v-15h25v-22h34v-15h35v52h36v-22h30v22h42v-42h30v-16h38v58h31v-24h32v24h34v31H170z" fill="#25261d" opacity=".8" />
        <path d="M188 146h33v-16h26v-21h32v21h20v16h42v-20h28v20h50v-31h34v16h23v15h51v-17h28v17h31v17H188z" fill="#393426" opacity=".72" />

        <SteamGear x={115} y={112} radius={39} />
        <SteamGear x={600} y={100} radius={30} reverse />
        <SteamGear x={530} y={158} radius={17} />

        <g className="scene-steam scene-steam-one" fill="none" stroke="#d7b36a" strokeLinecap="round" strokeWidth="3">
          <path d="M446 122c-11-9 11-13 0-23s11-14 0-24" />
        </g>
        <g className="scene-steam scene-steam-two" fill="none" stroke="#d7b36a" strokeLinecap="round" strokeWidth="2">
          <path d="M468 116c-9-8 9-12 0-20s9-12 0-20" />
        </g>

        <path d="M204 170h94v-12h35v12h44v-18h54v18h92v37H204z" fill="url(#dirt-face)" stroke="#a27c43" strokeWidth="1.5" />
        <path d="M204 170h94v-12h35v12h44v-18h54v18h92" fill="none" stroke="url(#grass-top)" strokeWidth="10" strokeLinejoin="miter" />
        <path d="M215 184h34m16 0h14m166 0h24m14 0h13m-260 12h18m34 0h23m151 0h18m18 0h22" stroke="#9a7441" strokeWidth="2" opacity=".55" />

        <g className="scene-miner">
          <path d="M305 115 333 88" stroke="#7d4d2e" strokeWidth="7" strokeLinecap="square" />
          <path d="M294 93h27v7h-19v12h-8z" fill="#c69d59" stroke="#e1c47d" strokeWidth="1.5" />
          <rect x="332" y="87" width="56" height="50" fill="#a8794a" stroke="#d4aa67" strokeWidth="2" />
          <rect x="326" y="78" width="68" height="14" fill="#71472f" stroke="#c28a49" strokeWidth="2" />
          <rect x="330" y="73" width="60" height="7" fill="#c18a48" />
          <rect x="341" y="101" width="12" height="11" fill="#26231a" />
          <rect x="367" y="101" width="12" height="11" fill="#26231a" />
          <rect x="344" y="104" width="6" height="5" fill="#d7b36a" />
          <rect x="370" y="104" width="6" height="5" fill="#d7b36a" />
          <rect x="353" y="119" width="15" height="5" fill="#49301e" />
          <rect x="329" y="138" width="62" height="39" fill="#6d4930" stroke="#a7773e" strokeWidth="2" />
          <path d="M329 148h62M340 139v37m39-37v37" stroke="#b38348" strokeWidth="2" opacity=".8" />
          <rect x="314" y="143" width="15" height="35" fill="#a8794a" />
          <rect x="391" y="143" width="15" height="35" fill="#a8794a" />
          <rect x="337" y="176" width="21" height="12" fill="#302719" />
          <rect x="364" y="176" width="21" height="12" fill="#302719" />
          <path d="M334 189h25m6 0h25" stroke="#d7b36a" strokeWidth="2" />
        </g>

        <g className="scene-spark">
          <path d="M248 80v12m-6-6h12" stroke="#e2bd70" strokeWidth="2" />
          <circle cx="280" cy="116" r="2" fill="#d58a45" />
          <circle cx="452" cy="82" r="2" fill="#d7b36a" />
          <path d="M499 111v10m-5-5h10" stroke="#d7b36a" strokeWidth="1.5" />
        </g>
      </svg>
    </div>
  )
}

export function PlayPage({ selected, canPlay, game, onPlay, onRequestSignIn, onOpenProfiles, onOpenNews }: Props) {
  const busy = game.status !== 'idle'
  const label = game.status === 'running' ? 'PLAYING' : busy ? 'STARTING…' : canPlay ? 'PLAY' : 'SIGN IN TO PLAY'
  const [news, setNews] = useState<NewsFeed | null>(null)
  const [newsError, setNewsError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function loadNews() {
      try {
        const result = await window.launcher.news.get()
        if (!active) return
        if (result.ok) {
          setNews(result.feed)
        } else {
          setNewsError(result.error)
        }
      } catch (error) {
        if (active) setNewsError(error instanceof Error ? error.message : 'Could not load news.')
      }
    }

    void loadNews()
    return () => {
      active = false
    }
  }, [])

  const latestPost = news?.posts.reduce<NewsPost | undefined>(
    (latest, post) => (!latest || post.date > latest.date ? post : latest),
    undefined
  )

  function handlePlay() {
    if (busy) return
    if (!canPlay) {
      onRequestSignIn()
      return
    }
    onPlay(selected.id)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-8 py-8 lg:flex-row lg:items-stretch">
      <section className="relative flex min-h-[28rem] min-w-0 flex-1 flex-col items-center justify-center overflow-hidden rounded-3xl border border-brass/15 bg-gradient-to-br from-panel/70 via-ink/35 to-copper/5 px-6 py-6 shadow-[inset_0_1px_0_rgba(215,179,106,0.1)]">
        <div aria-hidden className="pointer-events-none absolute inset-4 rounded-[1.35rem] border border-brass/10" />
        <div aria-hidden className="pointer-events-none absolute left-8 top-8 h-px w-24 bg-gradient-to-r from-brass/50 to-transparent" />
        <div aria-hidden className="pointer-events-none absolute bottom-8 right-8 h-px w-24 bg-gradient-to-l from-brass/50 to-transparent" />

        <div className="relative z-10 flex w-full flex-col items-center">
          <WorkshopAnimation />
          <div className="mb-3 flex w-full max-w-[30rem] items-center gap-3 text-brass/70">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-brass/40" />
            <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-brass" fill="none" aria-hidden>
              <path d="M7.5 2.8h9l5.2 8.7-5.2 9.7h-9l-5.2-9.7 5.2-8.7Z" fill="currentColor" fillOpacity=".2" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="12" cy="11.5" r="4.4" stroke="currentColor" strokeWidth="1.2" />
              <path d="M12 8.8v5.4M9.3 11.5h5.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.24em]">Field system / 01</span>
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-brass/40" />
          </div>
          <h1 className="text-center font-display text-5xl font-bold tracking-[0.05em] text-snow drop-shadow-[0_3px_12px_rgba(0,0,0,0.55)] sm:text-6xl">
            {APP_NAME}
          </h1>
          <p className="mt-2 text-center text-sm tracking-wide text-mute">{APP_TAGLINE}</p>

          {/* One button in two halves: PLAY on the left, an arrow to the profiles on the right */}
          <div className="mt-7 flex overflow-hidden rounded-xl border border-brass/45 bg-gradient-to-b from-accent to-copper text-ink shadow-[0_10px_30px_rgba(169,88,54,0.25)]">
            <button
              onClick={handlePlay}
              disabled={busy}
              className="min-w-[18rem] px-10 py-5 font-display text-3xl font-bold tracking-[0.12em] transition-[filter] hover:brightness-110 active:brightness-95 disabled:opacity-60"
            >
              {label}
            </button>
            <button
              onClick={onOpenProfiles}
              disabled={busy}
              aria-label="Change version or profile"
              title="Change version or profile"
              className="grid w-14 place-items-center border-l border-ink/30 transition-[filter] hover:brightness-110 active:brightness-95 disabled:opacity-60"
            >
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          </div>

          {/* Which profile will launch, or how the launch is going */}
          <div className="mt-5 flex min-h-14 w-full max-w-[28rem] flex-col items-center gap-2 text-center">
            {game.error && !busy ? (
              <p role="alert" className="text-sm text-accent">
                {game.error}
              </p>
            ) : busy ? (
              <>
                {game.status === 'working' && game.percent !== undefined && (
                  <div className="h-1 w-72 overflow-hidden rounded-full bg-raised">
                    <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${game.percent}%` }} />
                  </div>
                )}
                <p aria-live="polite" className="text-sm text-mute">
                  {game.message}
                  {game.status === 'working' && game.percent !== undefined ? ` ${game.percent}%` : ''}
                </p>
              </>
            ) : (
              <p className="text-sm font-medium text-brass/80">{profileLabel(selected)}</p>
            )}
          </div>
        </div>
      </section>

      <aside className="w-full shrink-0 rounded-2xl border border-brass/15 bg-panel/40 p-5 lg:h-full lg:w-72">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">Latest news</h2>
          <button
            onClick={onOpenNews}
            className="shrink-0 text-sm text-accent underline underline-offset-2 hover:text-snow"
          >
            All news
          </button>
        </div>

        {newsError ? (
          <p role="alert" className="mt-4 text-sm text-accent">
            Could not load the latest post: {newsError}
          </p>
        ) : latestPost ? (
          <article className="mt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-raised px-2.5 py-1 text-xs font-medium text-accent">{latestPost.tag}</span>
              <time dateTime={latestPost.date} className="text-xs text-mute">
                {new Date(`${latestPost.date}T00:00:00`).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric'
                })}
              </time>
            </div>
            <h3 className="mt-3 font-display text-lg font-semibold">{latestPost.title}</h3>
            <p className="mt-2 text-sm leading-5 text-mute">{latestPost.summary}</p>
          </article>
        ) : (
          <p aria-live="polite" className="mt-4 text-sm text-mute">
            {news ? 'There are no news posts yet.' : 'Loading the latest post…'}
          </p>
        )}
      </aside>
    </div>
  )
}
