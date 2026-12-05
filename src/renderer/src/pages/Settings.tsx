import { useEffect, useState } from 'react'

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-snow' : 'bg-raised'}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full transition-all ${
          on ? 'left-[22px] bg-ink' : 'left-0.5 bg-mute'
        }`}
      />
    </button>
  )
}

const USERNAME = /^[A-Za-z0-9_]{3,16}$/
const RESOLUTION_PRESETS = [
  {
    aspectRatio: '16:9 aspect ratio',
    options: [
      { width: 3840, height: 2160 },
      { width: 2560, height: 1440 },
      { width: 1920, height: 1080, popular: true },
      { width: 1600, height: 900 },
      { width: 1366, height: 768 },
      { width: 1280, height: 720 },
      { width: 1024, height: 576 },
      { width: 960, height: 540 }
    ]
  },
  {
    aspectRatio: '4:3 aspect ratio',
    options: [
      { width: 1600, height: 1200, popular: true },
      { width: 1280, height: 960 },
      { width: 1152, height: 864 },
      { width: 1024, height: 768 },
      { width: 800, height: 600 },
      { width: 640, height: 480 }
    ]
  }
]

interface Props {
  settings: LauncherSettings
  onChange: (patch: LauncherSettingsPatch) => void
}

export function SettingsPage({ settings, onChange }: Props) {
  const [name, setName] = useState(settings.devOffline.username)
  const [syncOpen, setSyncOpen] = useState(false)
  const [presetsOpen, setPresetsOpen] = useState(false)
  const [width, setWidth] = useState(String(settings.resolution.width))
  const [height, setHeight] = useState(String(settings.resolution.height))
  const [resolutionError, setResolutionError] = useState('')
  useEffect(() => setName(settings.devOffline.username), [settings.devOffline.username])
  useEffect(() => {
    setWidth(String(settings.resolution.width))
    setHeight(String(settings.resolution.height))
  }, [settings.resolution.width, settings.resolution.height])
  useEffect(() => {
    if (!syncOpen && !presetsOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSyncOpen(false)
        setPresetsOpen(false)
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [syncOpen, presetsOpen])
  const nameValid = USERNAME.test(name)
  function commitResolution() {
    const validWidth = /^\d+$/.test(width) && Number(width) >= 320 && Number(width) <= 7680
    const validHeight = /^\d+$/.test(height) && Number(height) >= 240 && Number(height) <= 4320
    if (!validWidth || !validHeight) {
      setResolutionError('Enter a width from 320 to 7680 and a height from 240 to 4320.')
      setWidth(String(settings.resolution.width))
      setHeight(String(settings.resolution.height))
      return
    }
    setResolutionError('')
    onChange({ resolution: { width: Number(width), height: Number(height) } })
  }

  function chooseResolution(presetWidth: number, presetHeight: number) {
    setWidth(String(presetWidth))
    setHeight(String(presetHeight))
    setResolutionError('')
    onChange({ resolution: { width: presetWidth, height: presetHeight } })
    setPresetsOpen(false)
  }

  const syncOptions = [
    { key: 'gameOptions', label: 'Game options', detail: 'Video, audio and controls' },
    { key: 'multiplayerServers', label: 'Multiplayer servers', detail: 'Your saved server list' },
    {
      key: 'resourcePacks',
      label: 'Resource packs',
      detail: 'Pack files and active selection · shared across all versions'
    },
    { key: 'creativeHotbars', label: 'Creative hotbars', detail: 'Saved hotbars' },
    {
      key: 'worlds',
      label: 'World saves',
      detail: 'Share saved worlds between Bolt Client versions on this computer'
    }
  ] as const

  return (
    <div className="h-full overflow-y-auto px-8 py-7">
      <div className="max-w-xl">
        <h1 className="font-display text-2xl font-semibold">Settings</h1>

        <section className="mt-8 border-b border-line pb-6">
          <div className="flex items-baseline justify-between">
            <label htmlFor="memory" className="font-medium">
              Game memory
            </label>
            <span className="font-display text-lg font-semibold">{settings.memoryGb} GB</span>
          </div>
          <p className="mt-1 text-sm text-mute">
            More memory is not always faster. Start at 4 GB and raise it only if the game stutters.
          </p>
          <input
            id="memory"
            type="range"
            min={2}
            max={8}
            step={1}
            value={settings.memoryGb}
            onChange={(e) => onChange({ memoryGb: Number(e.target.value) })}
            className="mt-4 w-full accent-snow"
          />
        </section>

        <section className="border-b border-line py-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-medium">Game resolution</p>
              <p className="mt-1 text-sm text-mute">Applied the next time Minecraft launches.</p>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 rounded-lg bg-raised px-2.5 py-2 text-sm text-mute">
                W
                <input
                  aria-label="Game resolution width"
                  type="text"
                  inputMode="numeric"
                  value={width}
                  onChange={(event) => setWidth(event.target.value)}
                  onBlur={commitResolution}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur()
                  }}
                  className="w-16 bg-transparent text-right text-snow outline-none"
                />
              </label>
              <span className="text-mute">×</span>
              <label className="flex items-center gap-1.5 rounded-lg bg-raised px-2.5 py-2 text-sm text-mute">
                H
                <input
                  aria-label="Game resolution height"
                  type="text"
                  inputMode="numeric"
                  value={height}
                  onChange={(event) => setHeight(event.target.value)}
                  onBlur={commitResolution}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur()
                  }}
                  className="w-16 bg-transparent text-right text-snow outline-none"
                />
              </label>
              <button
                type="button"
                onClick={() => setPresetsOpen(true)}
                className="rounded-lg bg-raised px-3 py-2 text-sm font-medium hover:bg-line"
              >
                Presets
              </button>
            </div>
          </div>
          {resolutionError && <p className="mt-2 text-sm text-accent">{resolutionError}</p>}
          <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-sm text-mute">
            <input
              type="checkbox"
              checked={settings.resolution.fullscreen}
              onChange={(event) => onChange({ resolution: { fullscreen: event.target.checked } })}
              className="h-4 w-4 accent-snow"
            />
            Launch in fullscreen mode
          </label>
        </section>

        <section className="flex items-center justify-between gap-6 border-b border-line py-6">
          <div>
            <p className="font-medium">Close the launcher when the game starts</p>
            <p className="mt-1 text-sm text-mute">Frees up memory while you play.</p>
          </div>
          <Toggle
            on={settings.closeOnLaunch}
            onChange={(v) => onChange({ closeOnLaunch: v })}
            label="Close the launcher when the game starts"
          />
        </section>

        <section className="flex items-center justify-between gap-6 border-b border-line py-6">
          <div>
            <p className="font-medium">Stay on the profile editor when launching</p>
            <p className="mt-1 text-sm text-mute">Keep the editor open while the game starts.</p>
          </div>
          <Toggle
            on={settings.stayOnProfileEditor}
            onChange={(v) => onChange({ stayOnProfileEditor: v })}
            label="Stay on the profile editor when launching"
          />
        </section>

        <section className="flex items-center justify-between gap-6 border-b border-line py-6">
          <div>
            <p className="font-medium">Sync settings across profiles</p>
            <p className="mt-1 text-sm text-mute">Choose which Minecraft settings and files to keep in sync.</p>
          </div>
          <button
            type="button"
            onClick={() => setSyncOpen(true)}
            className="shrink-0 rounded-lg bg-raised px-4 py-2 text-sm font-medium hover:bg-line"
          >
            Sync settings
          </button>
        </section>

        {/* Only exists when running with npm run dev, never in a released build. */}
        {import.meta.env.DEV && (
          <section className="py-6">
            <div className="flex items-center justify-between gap-6">
              <div>
                <p className="font-medium">Developer: offline test account</p>
                <p className="mt-1 text-sm text-mute">
                  Launch with a made-up name instead of signing in. It only works in singleplayer and local worlds.
                </p>
              </div>
              <Toggle
                on={settings.devOffline.enabled}
                onChange={(v) => onChange({ devOffline: { enabled: v } })}
                label="Offline test account"
              />
            </div>
            {settings.devOffline.enabled && (
              <div className="mt-4 flex flex-col gap-1.5">
                <label htmlFor="offline-name" className="text-sm text-mute">
                  Test username
                </label>
                <input
                  id="offline-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => (nameValid ? onChange({ devOffline: { username: name } }) : setName(settings.devOffline.username))}
                  className="w-56 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-snow hover:border-mute"
                />
                {!nameValid && <p className="text-sm text-accent">3 to 16 letters, numbers, or underscores.</p>}
              </div>
            )}
          </section>
        )}
      </div>

      {syncOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-5 py-8 backdrop-blur-md"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSyncOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="sync-settings-title"
            className="w-full max-w-xl overflow-hidden rounded-xl border border-line bg-ink shadow-2xl"
          >
            <div className="px-6 pt-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="sync-settings-title" className="font-display text-2xl font-semibold">
                    Sync across profiles
                  </h2>
                  <p className="mt-2 text-sm text-mute">Keep selected settings in sync between profiles and share worlds between Bolt Client versions.</p>
                </div>
                <button
                  type="button"
                  aria-label="Close sync settings"
                  onClick={() => setSyncOpen(false)}
                  className="rounded p-1 text-mute hover:text-snow"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      syncSettings: {
                        gameOptions: true,
                        multiplayerServers: true,
                        resourcePacks: true,
                        creativeHotbars: true,
                        worlds: true
                      }
                    })
                  }
                  className="rounded-lg bg-raised px-3 py-2 text-sm font-medium hover:bg-line"
                >
                  Sync all
                </button>
              </div>

              <div className="mt-2">
                {syncOptions.map(({ key, label, detail }) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-5 border-b border-line py-3"
                  >
                    <div>
                      <p className="text-sm font-medium">{label}</p>
                      <p className="mt-1 text-xs text-mute">{detail}</p>
                    </div>
                    <Toggle
                      on={settings.syncSettings[key]}
                      onChange={(value) => onChange({ syncSettings: { [key]: value } })}
                      label={`Sync ${label.toLowerCase()}`}
                    />
                  </div>
                ))}
              </div>

              <details className="my-3 rounded border border-line">
                <summary className="cursor-pointer px-3 py-2 text-sm text-mute hover:text-snow">
                  Sync details &amp; backups
                </summary>
                <p className="px-3 pb-3 text-xs leading-relaxed text-mute">
                  Sync is stored locally on this computer and applied when a profile launches or exits. World saves
                  can change format when opened in another Minecraft version, and older versions may not be able to
                  open a world after a newer version has updated it.
                </p>
              </details>
            </div>
            <div className="flex items-center justify-between border-t border-line px-6 py-3">
              <p className="text-xs text-mute">Choose what to keep in sync</p>
              <button
                type="button"
                onClick={() => setSyncOpen(false)}
                className="rounded-lg bg-gradient-to-b from-accent to-copper px-4 py-2 text-sm font-semibold text-ink hover:brightness-110"
              >
                Done
              </button>
            </div>
          </section>
        </div>
      )}

      {presetsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-5 py-8 backdrop-blur-md"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPresetsOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="resolution-presets-title"
            className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl border border-line bg-ink px-6 py-5 shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 id="resolution-presets-title" className="font-display text-2xl font-semibold">
                Select a Preset
              </h2>
              <button
                type="button"
                aria-label="Close resolution presets"
                onClick={() => setPresetsOpen(false)}
                className="rounded p-1 text-mute hover:text-snow"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
            {RESOLUTION_PRESETS.map(({ aspectRatio, options }) => (
              <section key={aspectRatio} className="mb-5 last:mb-0">
                <h3 className="mb-3 text-sm text-mute">{aspectRatio}</h3>
                <div className="grid grid-cols-2 gap-2.5">
                  {options.map(({ width: presetWidth, height: presetHeight, popular }) => (
                    <button
                      type="button"
                      key={`${presetWidth}x${presetHeight}`}
                      onClick={() => chooseResolution(presetWidth, presetHeight)}
                      className="rounded-lg bg-raised px-3 py-3 text-sm font-medium hover:bg-line"
                    >
                      {popular && <span className="mr-1.5 text-amber-400" aria-label="Popular">★</span>}
                      {presetWidth}x{presetHeight}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </section>
        </div>
      )}
    </div>
  )
}
