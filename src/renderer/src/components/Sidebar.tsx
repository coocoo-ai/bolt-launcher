import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

export type Page = 'play' | 'news' | 'profiles' | 'cosmetics' | 'settings'

const stroke = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true
}

const ITEMS: { id: Page; label: string; icon: ReactNode }[] = [
  {
    id: 'play',
    label: 'Play',
    icon: (
      <svg {...stroke}>
        <path d="M8 5v14l11-7z" />
      </svg>
    )
  },
  {
    id: 'profiles',
    label: 'Profiles',
    icon: (
      <svg {...stroke}>
        <path d="M12 3 3 8l9 5 9-5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5" />
      </svg>
    )
  },
  {
    id: 'news',
    label: 'News',
    icon: (
      <svg {...stroke}>
        <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" />
      </svg>
    )
  },
  {
    id: 'cosmetics',
    label: 'Cosmetics',
    icon: (
      <svg {...stroke}>
        <path d="m3 8 5 4 4-7 4 7 5-4-2 12H5L3 8Z" />
        <path d="M5 17h14" />
      </svg>
    )
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: (
      <svg {...stroke}>
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="8" cy="17" r="2" />
      </svg>
    )
  }
]

interface Props {
  page: Page
  onChange: (page: Page) => void
  account: LauncherAccount | null
  onSignIn: () => void
  onSignOut: () => void
}

function SkinAvatar({ account }: { account: LauncherAccount }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [account.skinUrl])

  if (!account.skinUrl || failed) {
    return (
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-brass/25 bg-raised text-xs font-bold text-brass">
        {account.name.charAt(0).toUpperCase()}
      </span>
    )
  }

  return (
    <span className="relative block h-8 w-8 shrink-0 overflow-hidden rounded-md bg-raised ring-1 ring-inset ring-brass/30">
      <img
        src={account.skinUrl}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
        className="absolute max-w-none select-none"
        style={{ left: '-32px', top: '-32px', width: '256px', height: '256px', imageRendering: 'pixelated' }}
      />
      <img
        src={account.skinUrl}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
        className="absolute max-w-none select-none"
        style={{ left: '-160px', top: '-32px', width: '256px', height: '256px', imageRendering: 'pixelated' }}
      />
    </span>
  )
}

export function Sidebar({ page, onChange, account, onSignIn, onSignOut }: Props) {
  return (
    <nav className="flex w-48 shrink-0 flex-col justify-between border-r border-brass/20 bg-ink/65 p-3" aria-label="Main">
      <div>
        <div className="mb-3 flex items-center gap-2 px-3 pb-3 pt-1">
          <span className="h-px flex-1 bg-gradient-to-r from-transparent to-brass/40" />
          <span className="text-[9px] font-semibold uppercase tracking-[0.24em] text-brass/70">Control deck</span>
          <span className="h-px flex-1 bg-gradient-to-l from-transparent to-brass/40" />
        </div>
        <ul className="flex flex-col gap-1.5">
          {ITEMS.map((item) => {
            const active = item.id === page
            return (
              <li key={item.id}>
                <button
                  onClick={() => onChange(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-sm font-medium transition-all ${
                    active
                      ? 'border-brass/25 bg-gradient-to-r from-brass/15 to-transparent text-brass shadow-[inset_3px_0_0_0_#d7b36a]'
                      : 'border-transparent text-mute hover:border-line hover:bg-panel/80 hover:text-snow'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {account ? (
        <div className="relative min-h-[4.5rem] rounded-xl border border-brass/20 bg-panel/60 p-3 shadow-[inset_0_1px_0_rgba(215,179,106,0.07)]">
          <span className="block overflow-hidden whitespace-nowrap text-clip text-sm font-medium text-snow">
            {account.name}
          </span>
          <button onClick={onSignOut} className="mt-2 text-sm text-mute transition-colors hover:text-snow">
            Sign out
          </button>
          <div className="absolute bottom-3 right-3">
            <SkinAvatar account={account} />
          </div>
        </div>
      ) : (
        <button
          onClick={onSignIn}
          className="flex items-center gap-3 rounded-lg border border-brass/20 bg-panel/40 px-3 py-2.5 text-left text-sm text-mute transition-colors hover:border-brass/50 hover:text-snow"
        >
          <span className="grid h-7 w-7 place-items-center rounded-md border border-brass/25 bg-raised text-xs font-bold text-brass">?</span>
          Sign in
        </button>
      )}
    </nav>
  )
}
