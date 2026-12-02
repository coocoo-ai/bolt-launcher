import { profileLabel, PVP_NAME, type Profile } from '../data/profiles'
import type { GameState } from '../data/game'
import { Select } from './Select'

interface Props {
  profiles: Profile[]
  selected: Profile
  onSelect: (id: string) => void
  onPlay: (id: string) => void
  canPlay: boolean
  onRequestSignIn: () => void
  game: GameState
}

export function PlayBar({ profiles, selected, onSelect, onPlay, canPlay, onRequestSignIn, game }: Props) {
  const official = profiles.filter((p) => p.kind === 'official')
  const custom = profiles.filter((p) => p.kind === 'custom')
  const busy = game.status !== 'idle'
  const enabledModCount = selected.mods.filter((mod) => mod.enabled !== false).length

  function handlePlay() {
    if (busy) return
    if (!canPlay) {
      onRequestSignIn()
      return
    }
    onPlay(selected.id)
  }

  const label = game.status === 'running' ? 'Playing' : busy ? 'Starting…' : canPlay ? 'Play' : 'Sign in to play'

  return (
    <div className="relative flex items-center justify-between gap-6 border-t border-line px-8 py-4">
      {/* Download progress, drawn along the top edge of the bar */}
      {game.status === 'working' && game.percent !== undefined && (
        <span
          className="absolute -top-px left-0 h-0.5 bg-accent transition-[width] duration-200"
          style={{ width: `${game.percent}%` }}
        />
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="profile" className="text-sm text-mute">
          Profile
        </label>
        <Select id="profile" value={selected.id} onChange={(e) => onSelect(e.target.value)} disabled={busy}>
          <optgroup label={PVP_NAME}>
            {official.map((p) => (
              <option key={p.id} value={p.id}>
                {profileLabel(p)}
              </option>
            ))}
          </optgroup>
          {custom.length > 0 && (
            <optgroup label="Your profiles">
              {custom.map((p) => (
                <option key={p.id} value={p.id}>
                  {profileLabel(p)}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
      </div>

      <div className="flex items-center gap-5">
        {game.error && !busy ? (
          <p role="alert" className="max-w-sm text-right text-sm text-accent">
            {game.error}
          </p>
        ) : (
          <p aria-live="polite" className="max-w-xs text-right text-sm text-mute">
            {busy
              ? `${game.message}${game.percent !== undefined && game.status === 'working' ? ` ${game.percent}%` : ''}`
              : `Fabric, ${enabledModCount} ${enabledModCount === 1 ? 'mod' : 'mods'}`}
          </p>
        )}
        <button
          onClick={handlePlay}
          disabled={busy}
          className="min-w-40 rounded-xl bg-accent px-8 py-3 font-display text-lg font-semibold text-ink transition-[filter,transform] hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
        >
          {label}
        </button>
      </div>
    </div>
  )
}
