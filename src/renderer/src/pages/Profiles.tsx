import { useEffect, useState } from 'react'
import { ProfileArt } from '../components/ProfileArt'
import { ProfileCreationDialog } from '../components/ProfileCreationDialog'
import { ProfileEditor } from '../components/ProfileEditor'
import { VersionSelect } from '../components/VersionSelect'
import { COMING_SOON_VERSIONS, PVP_VERSIONS, type Profile } from '../data/profiles'

interface Props {
  profiles: Profile[]
  initialSelectedId: string
  profilesLoaded: boolean
  busy: boolean
  gameRunning: boolean
  profilesWithNewMods: string[]
  onLaunch: (id: string, fromEditor?: boolean) => void
  onChangeVersion: (version: string) => void
  onCreate: (profile: Profile) => Profile
  onUpdate: (profile: Profile) => void
  onDelete: (id: string) => void
}

const primary =
  'w-full rounded-xl bg-accent px-4 py-3 font-display text-lg font-semibold text-ink transition-[filter] hover:brightness-110 active:brightness-95 disabled:opacity-60'
const secondary =
  'w-full rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-snow transition-colors hover:border-mute disabled:opacity-60'

// First click asks for confirmation, second click deletes.
function DeleteButton({ onConfirm }: { onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <button
      onClick={() => (confirming ? onConfirm() : setConfirming(true))}
      onBlur={() => setConfirming(false)}
      className={`${secondary} ${confirming ? 'border-accent text-accent' : 'text-mute'}`}
    >
      {confirming ? 'Click again to delete' : 'Delete profile'}
    </button>
  )
}

export function ProfilesPage({
  profiles,
  initialSelectedId,
  profilesLoaded,
  busy,
  gameRunning,
  profilesWithNewMods,
  onLaunch,
  onChangeVersion,
  onCreate,
  onUpdate,
  onDelete
}: Props) {
  // The profile whose options are showing in the bar on the right.
  const [panelId, setPanelId] = useState<string | null>(initialSelectedId)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const panel = profiles.find((p) => p.id === panelId) ?? null
  const editing = profiles.find((p) => p.id === editingId && p.kind === 'custom')

  useEffect(() => {
    if (!profilesLoaded || profiles.some((profile) => profile.id === panelId)) return
    setPanelId(profiles.find((profile) => profile.kind === 'official')?.id ?? null)
  }, [profiles, profilesLoaded, panelId])

  if (editing) {
    return (
      <ProfileEditor
        profile={editing}
        busy={busy}
        gameRunning={gameRunning}
        hasNewMods={profilesWithNewMods.includes(editing.id)}
        onLaunch={(id) => onLaunch(id, true)}
        onChange={onUpdate}
        onBack={() => setEditingId(null)}
      />
    )
  }

  function finishCreate(profile: Profile) {
    const created = onCreate(profile)
    setPanelId(created.id)
    setEditingId(created.id)
    setCreating(false)
  }

  function createCopy(base: Profile) {
    const created = onCreate({
      ...base,
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: `${base.name} copy`,
      kind: 'custom',
      mods: base.mods.map((mod) => ({ ...mod }))
    })
    setPanelId(created.id)
    setEditingId(created.id)
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="min-w-0 flex-1 overflow-y-auto px-8 py-7">
        <h1 className="font-display text-2xl font-semibold">Profiles</h1>
        <p className="mt-1 text-sm text-mute">Click a profile to see its options.</p>

        <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-6">
          {profiles.map((p) => {
            const active = p.id === panelId
            return (
              <button
                key={p.id}
                onClick={() => setPanelId(p.id)}
                aria-pressed={active}
                className="group text-left"
              >
                <ProfileArt
                  official={p.kind === 'official'}
                  image={p.image}
                  className={`border-2 transition-colors ${active ? 'border-accent' : 'border-transparent group-hover:border-line'}`}
                />
                <p className="mt-2 truncate font-medium text-snow">{p.name}</p>
                <p className="truncate text-sm text-mute">Minecraft {p.mcVersion}</p>
              </button>
            )
          })}

          <button onClick={() => setCreating(true)} className="group text-left">
            <span className="grid aspect-[4/3] w-full place-items-center rounded-2xl border-2 border-dashed border-line text-mute transition-colors group-hover:border-mute group-hover:text-snow">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <p className="mt-2 font-medium text-snow">New profile</p>
          </button>
        </div>
      </div>

      {panel && (
        <aside
          aria-label={`${panel.name} options`}
          className="flex w-[clamp(16rem,28%,28rem)] shrink-0 flex-col gap-4 overflow-y-auto border-l border-line p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words font-display text-xl font-semibold">{panel.name}</h2>
              <p className="mt-1 text-sm text-mute">
                Minecraft {panel.mcVersion}, {panel.loader},{' '}
                {panel.mods.filter((mod) => mod.enabled !== false).length +
                  (panel.modpack?.mods?.filter((mod) => mod.enabled !== false).length ?? panel.modpack?.modCount ?? 0)} enabled
                {' / '}{panel.mods.length + (panel.modpack?.mods?.length ?? panel.modpack?.modCount ?? 0)} mods
              </p>
            </div>
          </div>

          <button onClick={() => onLaunch(panel.id)} disabled={busy} className={primary}>
            Launch game
          </button>

          {panel.kind === 'official' ? (
            <div>
              <label htmlFor="bolt-version" className="text-sm text-mute">
                Minecraft version
              </label>
              <VersionSelect
                id="bolt-version"
                wrapperClassName="mt-1.5 w-full"
                value={panel.mcVersion}
                versions={PVP_VERSIONS}
                disabledVersions={COMING_SOON_VERSIONS}
                onChange={onChangeVersion}
                disabled={busy}
              />
              <p className="mt-2 text-sm text-mute">
                Bolt Client Base is maintained for you. Make a copy to add and customize your own mods.
              </p>
            </div>
          ) : (
            <button onClick={() => setEditingId(panel.id)} className={secondary}>
              Edit profile
            </button>
          )}

          {!panel.modpack && (
            <button onClick={() => createCopy(panel)} className={secondary}>
              Make a copy
            </button>
          )}

          {panel.kind === 'custom' && (
            <DeleteButton
              onConfirm={() => {
                onDelete(panel.id)
                setPanelId(null)
              }}
            />
          )}
        </aside>
      )}
      {creating && (
        <ProfileCreationDialog
          profiles={profiles}
          onCancel={() => setCreating(false)}
          onCreate={finishCreate}
        />
      )}
    </div>
  )
}
