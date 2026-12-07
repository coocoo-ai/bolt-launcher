import { useRef, useState } from 'react'
import { CUSTOM_PROFILE_VERSIONS, PVP_VERSIONS, type Profile } from '../data/profiles'
import { ProfileArt } from './ProfileArt'
import { VersionSelect } from './VersionSelect'

interface Props {
  profiles: Profile[]
  onCancel: () => void
  onCreate: (profile: Profile) => void
}

interface Draft {
  name: string
  mcVersion: string
  loader: Profile['loader']
  canChooseVanilla: boolean
  image?: string
  boltClientMod?: boolean
  mods: Profile['mods']
}

const loaders: { value: Profile['loader']; label: string; description: string }[] = [
  { value: 'Vanilla', label: 'Plain Vanilla', description: 'Standard Minecraft, with no mod loader.' },
  { value: 'Fabric', label: 'Fabric', description: 'Required to use Fabric mods.' }
]

const field =
  'w-full rounded-lg border border-line bg-raised px-3 py-2 text-sm text-snow placeholder:text-mute hover:border-mute'

function newProfileId(): string {
  return `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function ProfileCreationDialog({ profiles, onCancel, onCreate }: Props) {
  const [step, setStep] = useState<'options' | 'details' | 'mrpack'>('options')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const importId = useRef<string | null>(null)
  const imageInput = useRef<HTMLInputElement>(null)

  function close() {
    if (importId.current) {
      const currentImport = importId.current
      importId.current = null
      void window.launcher.profiles.cancelMrpackImport(currentImport)
    }
    onCancel()
  }

  function start(mode: 'custom' | 'bolt') {
    const bolt = profiles.find((profile) => profile.kind === 'official')
    setDraft(
      mode === 'bolt' && bolt
        ? {
            name: `${bolt.name} Base`,
            mcVersion: bolt.mcVersion,
            loader: bolt.loader,
            canChooseVanilla: false,
            boltClientMod: bolt.boltClientMod,
            mods: bolt.mods.map((mod) => ({ ...mod }))
          }
        : {
            name: 'New profile',
            mcVersion: PVP_VERSIONS[0],
            loader: 'Fabric',
            canChooseVanilla: mode === 'custom',
            mods: []
          }
    )
    setError(null)
    setStep('details')
  }

  function chooseImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Choose a PNG, JPEG, or WebP image.')
      return
    }
    if (file.size > 1024 * 1024) {
      setError('Profile pictures must be 1 MB or smaller.')
      return
    }

    const reader = new FileReader()
    reader.onerror = () => setError('Could not read the selected image.')
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setError('Could not read the selected image.')
        return
      }
      setDraft((current) => (current ? { ...current, image: reader.result as string } : current))
      setError(null)
    }
    reader.readAsDataURL(file)
  }

  function createProfile() {
    if (!draft) return
    const name = draft.name.trim()
    if (!name) {
      setError('Enter a profile name.')
      return
    }
    onCreate({
      id: newProfileId(),
      name,
      kind: 'custom',
      mcVersion: draft.mcVersion,
      loader: draft.loader,
      ...(draft.image ? { image: draft.image } : {}),
      ...(draft.boltClientMod ? { boltClientMod: true } : {}),
      mods: draft.mods
    })
  }

  async function importMrpack(includeBoltClientMod: boolean) {
    const profileId = newProfileId()
    const currentImport = newProfileId()
    importId.current = currentImport
    setImporting(true)
    setError(null)
    try {
      const result = await window.launcher.profiles.importMrpack({
        profileId,
        importId: currentImport,
        includeBoltClientMod
      })
      if (importId.current !== currentImport) return
      importId.current = null
      setImporting(false)
      if (!result.ok) {
        if (!result.cancelled) setError(result.error ?? 'Could not import the modpack.')
        return
      }
      onCreate({
        id: profileId,
        name: result.name,
        kind: 'custom',
        mcVersion: result.mcVersion,
        loader: 'Fabric',
        modpack: {
          name: result.name,
          modCount: result.modCount,
          loaderVersion: result.loaderVersion,
          mods: result.mods
        },
        ...(includeBoltClientMod ? { boltClientMod: true } : {}),
        mods: []
      })
    } catch (cause) {
      if (importId.current !== currentImport) return
      importId.current = null
      setImporting(false)
      setError(cause instanceof Error ? cause.message : 'Could not import the modpack.')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-profile-title"
        className="relative w-full max-w-xl rounded-2xl border border-line bg-ink p-6 shadow-2xl"
      >
        <button
          onClick={close}
          aria-label="Cancel profile creation"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-mute transition-colors hover:text-snow"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>

        {step === 'options' ? (
          <>
            <h2 id="create-profile-title" className="pr-10 font-display text-2xl font-semibold">
              Create a profile
            </h2>
            <p className="mt-1 text-sm text-mute">Choose how you want to get started.</p>
            <div className="mt-6 grid gap-3">
              <button
                onClick={() => start('custom')}
                className="rounded-xl border border-line p-4 text-left transition-colors hover:border-accent"
              >
                <span className="font-medium">Custom setup</span>
                <span className="mt-1 block text-sm text-mute">Start with an empty profile and add your own mods.</span>
              </button>
              <button
                onClick={() => start('bolt')}
                className="rounded-xl border border-line p-4 text-left transition-colors hover:border-accent"
              >
                <span className="font-medium">Bolt Client Base</span>
                <span className="mt-1 block text-sm text-mute">Start with Bolt Client Base’s PvP setup, then add your own mods.</span>
              </button>
              <button
                onClick={() => setStep('mrpack')}
                disabled={importing}
                className="rounded-xl border border-line p-4 text-left transition-colors hover:border-accent disabled:opacity-60"
              >
                <span className="font-medium">{importing ? 'Importing modpack…' : 'Upload a modpack (.mrpack)'}</span>
                <span className="mt-1 block text-sm text-mute">
                  {importing ? 'Downloading mod files and applying pack overrides.' : 'Import a Fabric modpack from a .mrpack file.'}
                </span>
              </button>
            </div>
          </>
        ) : step === 'mrpack' ? (
          <>
            <h2 id="create-profile-title" className="pr-10 font-display text-2xl font-semibold">
              Choose a modpack setup
            </h2>
            <p className="mt-1 text-sm text-mute">Pick what to include alongside the mods from your .mrpack file.</p>
            <div className="mt-6 grid gap-3">
              <button
                onClick={() => void importMrpack(true)}
                disabled={importing}
                className="rounded-xl border border-line p-4 text-left transition-colors hover:border-accent disabled:opacity-60"
              >
                <span className="font-medium">Bolt Client Base</span>
                <span className="mt-1 block text-sm text-mute">
                  Add Bolt Client to the imported pack. The pack must use a Minecraft version supported by Bolt Client.
                </span>
              </button>
              <button
                onClick={() => void importMrpack(false)}
                disabled={importing}
                className="rounded-xl border border-line p-4 text-left transition-colors hover:border-accent disabled:opacity-60"
              >
                <span className="font-medium">Custom setup</span>
                <span className="mt-1 block text-sm text-mute">Import only the mods and settings included in the modpack.</span>
              </button>
            </div>
            {importing && (
              <p role="status" className="mt-4 text-sm text-mute">Importing modpack… Downloading mod files and applying pack overrides.</p>
            )}
            <div className="mt-7 flex justify-end">
              <button
                onClick={() => {
                  if (!importing) {
                    setError(null)
                    setStep('options')
                  }
                }}
                disabled={importing}
                className="rounded-lg border border-line px-4 py-2 text-sm text-snow transition-colors hover:border-mute disabled:opacity-60"
              >
                Back
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="create-profile-title" className="pr-10 font-display text-2xl font-semibold">
              Profile details
            </h2>
            <div className="mt-6 flex items-center gap-5">
              <div className="w-36 shrink-0">
                <ProfileArt image={draft?.image} official={false} />
              </div>
              <div>
                <button
                  onClick={() => imageInput.current?.click()}
                  className="rounded-lg border border-line px-3 py-2 text-sm text-snow transition-colors hover:border-mute"
                >
                  Upload picture
                </button>
                <input
                  ref={imageInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={chooseImage}
                  className="hidden"
                />
                <p className="mt-2 text-xs text-mute">PNG, JPEG, or WebP. Maximum 1 MB.</p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm text-mute">
                Profile name
                <input
                  value={draft?.name ?? ''}
                  maxLength={40}
                  onChange={(event) =>
                    setDraft((current) => (current ? { ...current, name: event.target.value } : current))
                  }
                  className={field}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm text-mute">
                Minecraft version
                <VersionSelect
                  value={draft?.mcVersion ?? PVP_VERSIONS[0]}
                  versions={draft?.boltClientMod ? PVP_VERSIONS : CUSTOM_PROFILE_VERSIONS}
                  onChange={(version) =>
                    setDraft((current) => (current ? { ...current, mcVersion: version } : current))
                  }
                />
              </label>
            </div>

            <fieldset className="mt-5">
              <legend className="text-sm font-medium text-mute">Mod loader</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {loaders.map((loader) => {
                  const disabled = loader.value === 'Vanilla' && !draft?.canChooseVanilla
                  const selected = draft?.loader === loader.value
                  return (
                    <label
                      key={loader.value}
                      className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                        selected ? 'border-accent bg-accent/5' : 'border-line bg-raised/20 hover:border-mute'
                      } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
                    >
                      <input
                        type="radio"
                        name="profile-loader"
                        value={loader.value}
                        checked={selected}
                        disabled={disabled}
                        onChange={() =>
                          setDraft((current) => (current ? { ...current, loader: loader.value } : current))
                        }
                        className="mt-1 accent-accent"
                      />
                      <span>
                        <span className="block text-sm font-medium text-snow">{loader.label}</span>
                        <span className="mt-0.5 block text-xs leading-5 text-mute">{loader.description}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
              {draft && !draft.canChooseVanilla && (
                <p className="mt-2 text-xs text-mute">Bolt Client Base requires Fabric.</p>
              )}
            </fieldset>
          </>
        )}

        {error && (
          <p role="alert" className="mt-4 text-sm text-accent">
            {error}
          </p>
        )}

        {step === 'details' && (
          <div className="mt-7 flex justify-end gap-3">
            <button
              onClick={() => {
                setError(null)
                setStep('options')
              }}
              className="rounded-lg border border-line px-4 py-2 text-sm text-snow transition-colors hover:border-mute"
            >
              Back
            </button>
            <button
              onClick={createProfile}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-ink transition-[filter] hover:brightness-110"
            >
              Create profile
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
