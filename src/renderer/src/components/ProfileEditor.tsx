import { useEffect, useRef, useState } from 'react'
import { BOLT_CLIENT, CUSTOM_PROFILE_VERSIONS, PVP_VERSIONS, type Profile } from '../data/profiles'
import { ModDetails } from './ModDetails'
import { ModIcon } from './ModIcon'
import { ModSearch } from './ModSearch'
import { ProfileArt } from './ProfileArt'
import { VersionSelect } from './VersionSelect'

interface Props {
  profile: Profile
  busy: boolean
  gameRunning: boolean
  hasNewMods: boolean
  onLaunch: (id: string) => void
  onChange: (profile: Profile) => void
  onBack: () => void
}

interface ModDetailTarget {
  projectId: string
  projectIds: string[]
  title: string
  description: string
  iconUrl: string | null
}

const input =
  'rounded-lg border border-line bg-raised px-3 py-2 text-sm text-snow placeholder:text-mute hover:border-mute'

export function ProfileEditor({ profile, busy, gameRunning, hasNewMods, onLaunch, onChange, onBack }: Props) {
  // 'edit' shows the profile and its mods. 'add' is the page for finding more mods.
  const [view, setView] = useState<'edit' | 'add'>('edit')
  const [detailTarget, setDetailTarget] = useState<ModDetailTarget | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [folderError, setFolderError] = useState<string | null>(null)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const profileRef = useRef(profile)
  profileRef.current = profile

  // Mods are matched by ID or slug, because the Bolt Client list uses slugs.
  const installed = new Set(profile.mods.flatMap((m) => (m.project ? [m.project] : [])))
  const importedPackMods = profile.modpack?.mods ?? []
  const packModCount = profile.modpack ? (profile.modpack.mods?.length ?? profile.modpack.modCount) : 0
  const enabledPackModCount = profile.modpack?.mods
    ? importedPackMods.filter((mod) => mod.enabled !== false).length
    : packModCount
  const enabledCount = profile.mods.filter((mod) => mod.enabled !== false).length + enabledPackModCount
  const disabledCount = profile.mods.filter((mod) => mod.enabled === false).length + packModCount - enabledPackModCount
  const totalCount = profile.mods.length + packModCount
  const modCount = `${totalCount} ${totalCount === 1 ? 'mod' : 'mods'}`
  const displayedMods: { mod: Profile['mods'][number]; index: number; fromPack: boolean }[] = [
    ...profile.mods.map((mod, index) => ({ mod, index, fromPack: false })),
    ...importedPackMods.map((mod, index) => ({
      mod: { name: mod.name, versionNumber: mod.version, enabled: mod.enabled !== false },
      index,
      fromPack: true
    }))
  ]
  const profileVersions = profile.boltClientMod ? PVP_VERSIONS : CUSTOM_PROFILE_VERSIONS
  const unsupportedBoltVersion = profile.boltClientMod === true && !PVP_VERSIONS.includes(profile.mcVersion)

  // The version of each mod that Play would install, looked up from Modrinth.
  // Keyed by Minecraft version and mod, so switching versions never shows stale numbers.
  const [versions, setVersions] = useState<Record<string, string | null>>({})
  const [installedVersions, setInstalledVersions] = useState<Record<string, InstalledModVersion>>({})
  const [loadingVersions, setLoadingVersions] = useState(false)
  const [updatingMods, setUpdatingMods] = useState(false)
  const [uploadingMods, setUploadingMods] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [draggingMods, setDraggingMods] = useState(false)
  const canEditMods = !busy || gameRunning
  const imageInput = useRef<HTMLInputElement>(null)
  const modDragDepth = useRef(0)
  const versionKey = (project: string) => `${profile.mcVersion}:${project}`
  const projectList = profile.mods.flatMap((m) => (m.project ? [m.project] : []))
  const pending = projectList.filter((p) => versions[versionKey(p)] === undefined)
  const missingIconProjects = [...new Set(profile.mods.flatMap((mod) => (mod.project && !mod.icon ? [mod.project] : [])))]

  useEffect(() => {
    if (!moreOpen) return
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !moreMenuRef.current?.contains(event.target)) setMoreOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [moreOpen])

  async function openProfileFolder() {
    setMoreOpen(false)
    setFolderError(null)
    try {
      const result = await window.launcher.profiles.openFolder(profile.id)
      if (!result.ok) setFolderError(result.error ?? 'Could not open the profile folder.')
    } catch (error) {
      setFolderError(error instanceof Error ? error.message : 'Could not open the profile folder.')
    }
  }

  function chooseImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setImageError('Choose a PNG, JPEG, or WebP image.')
      return
    }
    if (file.size > 1024 * 1024) {
      setImageError('Profile pictures must be 1 MB or smaller.')
      return
    }

    const profileId = profile.id
    const reader = new FileReader()
    reader.onerror = () => setImageError('Could not read the selected image.')
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setImageError('Could not read the selected image.')
        return
      }
      const current = profileRef.current
      if (current.id !== profileId) return
      onChange({ ...current, image: reader.result })
      setImageError(null)
    }
    reader.readAsDataURL(file)
  }

  useEffect(() => {
    if (view !== 'edit' || profile.loader !== 'Fabric' || pending.length === 0) return
    let active = true
    const mcVersion = profile.mcVersion
    setLoadingVersions(true)
    window.launcher.mods.versions({ profileId: profile.id, projects: projectList, mcVersion }).then((result) => {
      if (!active) return
      setLoadingVersions(false)
      if (!result.ok) {
        setUpdateError(result.error)
        return
      }
      setInstalledVersions(result.installed)
      setVersions((prev) => {
        const next = { ...prev }
        for (const [project, value] of Object.entries(result.versions)) next[`${mcVersion}:${project}`] = value
        return next
      })
    }).catch((error) => {
      if (!active) return
      setLoadingVersions(false)
      setUpdateError(error instanceof Error ? error.message : 'Could not check mod versions.')
    })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, profile.id, profile.mcVersion, profile.loader, pending.join(',')])

  useEffect(() => {
    if (view !== 'edit' || missingIconProjects.length === 0) return
    let active = true
    const profileId = profile.id
    window.launcher.mods.icons({ projects: missingIconProjects }).then((result) => {
      if (!active) return
      if (!result.ok) {
        setUpdateError(result.error)
        return
      }

      const current = profileRef.current
      if (current.id !== profileId) return
      let changed = false
      const mods = current.mods.map((mod) => {
        const icon = mod.project && !mod.icon ? result.icons[mod.project] : undefined
        if (!icon) return mod
        changed = true
        return { ...mod, icon }
      })
      if (changed) onChange({ ...current, mods })
    }).catch((error) => {
      if (!active) return
      setUpdateError(error instanceof Error ? error.message : 'Could not load mod icons.')
    })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, profile.id, missingIconProjects.join(',')])

  function versionText(mod: Profile['mods'][number]): { text: string; title?: string; unavailable?: boolean } {
    if (mod.localFile) return { text: 'Uploaded file' }
    if (!mod.project) return { text: '—' }
    if (mod.versionId && mod.versionNumber) return { text: mod.versionNumber, title: `Selected version ${mod.versionNumber}` }
    const found = versions[versionKey(mod.project)]
    if (found === undefined) return { text: loadingVersions ? '…' : '—' }
    if (found === null) {
      return { text: 'Unavailable', title: `No version for Minecraft ${profile.mcVersion} on Fabric`, unavailable: true }
    }
    return { text: found, title: found }
  }

  function addMod(hit: ModSearchHit) {
    if (!canEditMods || installed.has(hit.id) || installed.has(hit.slug)) return
    onChange({
      ...profile,
      mods: [...profile.mods, { name: hit.title, why: hit.description, project: hit.id, icon: hit.iconUrl ?? undefined }]
    })
  }

  function addDetailedMod() {
    if (
      !canEditMods ||
      !detailTarget ||
      profile.mods.some((mod) => detailTarget.projectIds.includes(mod.project ?? ''))
    ) return
    onChange({
      ...profile,
      mods: [
        ...profile.mods,
        {
          name: detailTarget.title,
          why: detailTarget.description || undefined,
          project: detailTarget.projectId,
          icon: detailTarget.iconUrl ?? undefined
        }
      ]
    })
  }

  function removeMod(index: number) {
    onChange({ ...profile, mods: profile.mods.filter((_, i) => i !== index) })
  }

  function removePackMod(index: number) {
    if (!profile.modpack?.mods) return
    const mods = profile.modpack.mods.filter((_, i) => i !== index)
    onChange({ ...profile, modpack: { ...profile.modpack, mods, modCount: mods.length } })
  }

  function setPackModEnabled(index: number, enabled: boolean) {
    if (!profile.modpack?.mods) return
    const mods = profile.modpack.mods.map((mod, i) => i === index ? { ...mod, enabled } : mod)
    onChange({ ...profile, modpack: { ...profile.modpack, mods } })
  }

  function setModEnabled(index: number, enabled: boolean) {
    onChange({
      ...profile,
      mods: profile.mods.map((mod, i) => (i === index ? { ...mod, enabled } : mod))
    })
  }

  async function uploadModFiles(files?: File[]) {
    if (!canEditMods || uploadingMods) return
    setUploadingMods(true)
    setUpdateError(null)
    try {
      const result = files
        ? await window.launcher.mods.uploadDroppedFiles(profile.id, files)
        : await window.launcher.mods.uploadFiles(profile.id)
      if (!result.ok) {
        setUpdateError(result.error)
        return
      }
      if (result.mods.length > 0) {
        onChange({
          ...profile,
          mods: [...profile.mods, ...result.mods.map((mod) => ({ ...mod, enabled: true }))]
        })
      }
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : 'Could not add the selected mod files.')
    } finally {
      setUploadingMods(false)
    }
  }

  function hasFileDrag(event: React.DragEvent<HTMLElement>) {
    return Array.from(event.dataTransfer.types).includes('Files')
  }

  function handleModDragEnter(event: React.DragEvent<HTMLElement>) {
    if (!hasFileDrag(event)) return
    event.preventDefault()
    modDragDepth.current += 1
    if (profile.loader === 'Fabric' && canEditMods && !uploadingMods) setDraggingMods(true)
  }

  function handleModDragOver(event: React.DragEvent<HTMLElement>) {
    if (!hasFileDrag(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect =
      profile.loader === 'Fabric' && canEditMods && !uploadingMods ? 'copy' : 'none'
  }

  function handleModDragLeave(event: React.DragEvent<HTMLElement>) {
    if (!hasFileDrag(event)) return
    modDragDepth.current = Math.max(0, modDragDepth.current - 1)
    if (modDragDepth.current === 0) setDraggingMods(false)
  }

  function handleModDrop(event: React.DragEvent<HTMLElement>) {
    if (!hasFileDrag(event)) return
    event.preventDefault()
    modDragDepth.current = 0
    setDraggingMods(false)
    const files = Array.from(event.dataTransfer.files)
    if (files.length === 0) return
    if (profile.loader !== 'Fabric') {
      setUpdateError('Local mod files can only be added to a Fabric profile.')
      return
    }
    if (!canEditMods || uploadingMods) {
      setUpdateError('Wait until Minecraft has finished starting or the current upload is finished before adding mod files.')
      return
    }
    void uploadModFiles(files)
  }

  async function updateMods() {
    setUpdatingMods(true)
    setUpdateError(null)
    try {
      const projects = profile.mods.flatMap((mod) => (mod.project && mod.enabled !== false ? [mod.project] : []))
      const modVersions = Object.fromEntries(
        profile.mods.flatMap((mod) =>
          mod.project && mod.enabled !== false && mod.versionId ? [[mod.project, mod.versionId]] : []
        )
      )
      const result = await window.launcher.mods.update({
        profileId: profile.id,
        projects,
        modVersions,
        mcVersion: profile.mcVersion,
        includeSupportMods: !profile.modpack,
        includeModMenu: profile.id !== BOLT_CLIENT.id
      })
      if (!result.ok) {
        setUpdateError(result.error)
        return
      }
      setInstalledVersions(
        Object.fromEntries(
          Object.entries(result.versions).map(([project, versionNumber]) => [
            project,
            { versionNumber, ...(result.versionIds[project] ? { versionId: result.versionIds[project] } : {}) }
          ])
        )
      )
      setVersions((prev) => {
        const next = { ...prev }
        for (const mod of profile.mods) {
          if (mod.project && mod.enabled !== false && !mod.versionId && result.versions[mod.project]) {
            next[versionKey(mod.project)] = result.versions[mod.project]
          }
        }
        return next
      })
      if (result.skipped.length > 0) {
        setUpdateError(`Could not find compatible versions for: ${result.skipped.join(', ')}`)
      }
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : 'Could not update mods.')
    } finally {
      setUpdatingMods(false)
    }
  }

  const detailMod = detailTarget
    ? profile.mods.find((mod) => detailTarget.projectIds.includes(mod.project ?? ''))
    : undefined
  const relaunchNotice =
    gameRunning && hasNewMods ? (
      <p role="status" className="mt-4 rounded-xl border border-brass/25 bg-brass/5 px-4 py-3 text-sm text-brass">
        Minecraft is running. Mod changes are saved to this profile and take effect the next time you launch it.
      </p>
    ) : null
  if (detailTarget) {
    return (
      <ModDetails
        projectId={detailTarget.projectId}
        mcVersion={profile.mcVersion}
        fallbackTitle={detailTarget.title}
        selectedVersionId={detailMod?.versionId}
        isAdded={!!detailMod}
        canEdit={canEditMods}
        onAdd={addDetailedMod}
        onBack={() => setDetailTarget(null)}
        relaunchNotice={relaunchNotice}
        onSelectVersion={(version) => {
          if (!canEditMods) return
          if (!detailMod && !version) return
          const versionFields = { versionId: version?.id, versionNumber: version?.versionNumber }
          onChange({
            ...profile,
            mods: detailMod
              ? profile.mods.map((mod) =>
                  mod.project === detailMod.project ? { ...mod, ...versionFields } : mod
                )
              : [
                  ...profile.mods,
                  {
                    name: detailTarget.title,
                    why: detailTarget.description || undefined,
                    project: detailTarget.projectId,
                    icon: detailTarget.iconUrl ?? undefined,
                    ...versionFields
                  }
                ]
          })
        }}
      />
    )
  }

  if (view === 'add') {
    return (
      <div className="h-full min-h-0 overflow-y-auto px-5 py-6 sm:px-8 sm:py-7">
        <div className="mx-auto flex h-full min-h-0 max-w-6xl flex-col">
          <button
            onClick={() => setView('edit')}
            className="inline-flex w-fit items-center gap-2 rounded-lg py-1 text-sm font-medium text-mute transition-colors hover:text-snow"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m15 18-6-6 6-6M9 12h12" />
            </svg>
            Back to profile
          </button>

          <div className="mt-6">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">Mod library</p>
            <h1 className="mt-1 font-display text-3xl font-semibold">Add mods</h1>
            <p className="mt-1 text-sm text-mute">
              Discover Fabric mods for <span className="font-medium text-snow">{profile.name || 'your profile'}</span>
              <span className="mx-2 text-line">/</span>Minecraft {profile.mcVersion}
            </p>
            {relaunchNotice}
          </div>

          <div className="mt-5 flex min-h-0 flex-1 flex-col rounded-2xl border border-line bg-panel/60 p-4 sm:p-5">
            <ModSearch
              mcVersion={profile.mcVersion}
              canAdd={canEditMods}
              isAdded={(hit) => installed.has(hit.id) || installed.has(hit.slug)}
              onAdd={addMod}
              onSelect={(hit) =>
                setDetailTarget({
                  projectId: hit.id,
                  projectIds: [hit.id, hit.slug],
                  title: hit.title,
                  description: hit.description,
                  iconUrl: hit.iconUrl
                })
              }
            />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto px-5 py-6 sm:px-8 sm:py-7">
      <div className="mx-auto max-w-6xl pb-6">
        <div className="flex items-center justify-between gap-4">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-lg py-1 text-sm font-medium text-mute transition-colors hover:text-snow"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m15 18-6-6 6-6M9 12h12" />
            </svg>
            All profiles
          </button>
          <button
            onClick={() => onLaunch(profile.id)}
            disabled={busy || unsupportedBoltVersion}
            title={
              busy
                ? 'A game is already starting or running'
                : unsupportedBoltVersion
                  ? 'Choose a Minecraft version supported by Bolt Client Base before launching'
                  : undefined
            }
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-ink transition-[filter,transform] hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M7 4.8v14.4L19 12 7 4.8z" />
            </svg>
            Play profile
          </button>
        </div>

        <section className="relative mt-5 overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-panel via-panel to-raised/60 p-5 sm:p-6">
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <div className="relative w-24 shrink-0 sm:w-28">
                <ProfileArt
                  image={profile.image}
                  official={profile.kind === 'official'}
                  className="rounded-xl"
                  iconClassName="h-12 w-12"
                />
                <button
                  type="button"
                  onClick={() => imageInput.current?.click()}
                  aria-label="Change profile picture"
                  title="Change profile picture"
                  className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-lg border border-white/15 bg-ink/80 text-snow shadow transition-colors hover:bg-ink"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                  </svg>
                </button>
                <input
                  ref={imageInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={chooseImage}
                  className="hidden"
                />
                {imageError && (
                  <p role="alert" className="absolute left-0 top-full z-10 mt-2 w-52 rounded-lg border border-accent/25 bg-ink px-3 py-2 text-xs text-accent shadow-lg">
                    {imageError}
                  </p>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">Profile editor</p>
                <h1 className="mt-1 break-words font-display text-2xl font-semibold sm:text-3xl">
                  {profile.name || 'Untitled profile'}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-line bg-ink/40 px-2.5 py-1 text-xs font-medium text-snow">
                    Minecraft {profile.mcVersion}
                  </span>
                  <span className="rounded-full border border-line bg-ink/40 px-2.5 py-1 text-xs font-medium text-mute">
                    {profile.loader}
                  </span>
                  {profile.modpack && (
                    <span className="rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
                      Modpack
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="grid grid-cols-3 gap-2 lg:w-72">
                {[
                  { label: 'Total', value: totalCount },
                  { label: 'Enabled', value: enabledCount },
                  { label: 'Turned off', value: disabledCount }
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl border border-line/80 bg-ink/35 px-3 py-2.5">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-mute">{stat.label}</p>
                    <p className="mt-0.5 font-display text-xl font-semibold text-snow">{stat.value}</p>
                  </div>
                ))}
              </div>
              <div className="relative" ref={moreMenuRef}>
                <button
                  type="button"
                  aria-label="More profile options"
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  title="More options"
                  onClick={() => setMoreOpen((open) => !open)}
                  className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-ink/35 text-mute transition-colors hover:border-mute hover:text-snow"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <circle cx="5" cy="12" r="1.8" />
                    <circle cx="12" cy="12" r="1.8" />
                    <circle cx="19" cy="12" r="1.8" />
                  </svg>
                </button>
                {moreOpen && (
                  <div role="menu" className="absolute right-0 top-12 z-20 min-w-44 rounded-xl border border-line bg-panel p-1.5 shadow-xl">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={openProfileFolder}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-snow transition-colors hover:bg-raised"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                        <path d="M3 10h18" />
                      </svg>
                      Open folder
                    </button>
                  </div>
                )}
              </div>
            </div>
            {folderError && (
              <p role="alert" className="absolute bottom-2 right-4 z-10 max-w-sm rounded-lg border border-accent/25 bg-ink px-3 py-2 text-xs text-accent shadow-lg">
                {folderError}
              </p>
            )}
          </div>
        </section>

        <section className="mt-4 rounded-2xl border border-line bg-panel/45 p-5 sm:p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-mute">Personalize</p>
            <h2 className="mt-1 font-display text-lg font-semibold">Profile settings</h2>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label htmlFor="profile-name" className="flex flex-col gap-1.5 text-sm font-medium text-mute">
              Profile name
              <input
                id="profile-name"
                value={profile.name}
                maxLength={40}
                onChange={(e) => onChange({ ...profile, name: e.target.value })}
                className={`${input} h-11`}
              />
            </label>
            <label htmlFor="profile-version" className="flex flex-col gap-1.5 text-sm font-medium text-mute">
              Minecraft version
              <VersionSelect
                id="profile-version"
                value={profile.mcVersion}
                versions={profileVersions}
                disableUnlistedVersion={profile.boltClientMod}
                onChange={(version) => onChange({ ...profile, mcVersion: version })}
                disabled={!!profile.modpack}
              />
              <span className="text-xs font-normal text-mute">
                {profile.modpack
                  ? 'Set by the imported modpack'
                  : unsupportedBoltVersion
                    ? 'Choose a supported version before launching this profile.'
                    : profile.boltClientMod
                      ? 'Bolt Client Base is available only on the listed versions.'
                      : 'Mods are filtered for this version'}
              </span>
            </label>
          </div>

          {profile.modpack && (
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-accent/20 bg-accent/5 p-3.5">
              <svg className="mt-0.5 shrink-0 text-accent" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m12 3 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5" />
              </svg>
              <p className="text-sm leading-6 text-mute">
                <span className="font-medium text-snow">{profile.modpack.name}</span> supplies {profile.modpack.modCount}{' '}
                {profile.modpack.modCount === 1 ? 'mod' : 'mods'}. Pack files and the Minecraft version are managed
                together; you can still add personal mods below.
              </p>
            </div>
          )}
        </section>

        <section
          onDragEnter={handleModDragEnter}
          onDragOver={handleModDragOver}
          onDragLeave={handleModDragLeave}
          onDrop={handleModDrop}
          className={`relative mt-4 rounded-2xl border p-4 transition-colors sm:p-5 ${
            draggingMods ? 'border-accent bg-accent/10' : 'border-line bg-panel/45'
          }`}
        >
          {draggingMods && (
            <div role="status" className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-xl border-2 border-dashed border-accent bg-ink/85 text-center text-sm font-semibold text-accent">
              Drop .jar files to add them
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-xl font-semibold">Your mods</h2>
                <span className="rounded-full bg-raised px-2.5 py-1 text-xs font-semibold text-mute">{totalCount}</span>
              </div>
              <p className="mt-1 text-sm text-mute">
              Toggle mods on or off, check versions, remove ones you no longer need, or drop .jar files here to add them.
              </p>
            </div>
            {profile.loader === 'Fabric' && (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setView('add')}
                  disabled={!canEditMods}
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-ink transition-[filter,transform] hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                  Add mods
                </button>
                <button
                  onClick={() => uploadModFiles()}
                  disabled={!canEditMods || uploadingMods}
                  className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-snow transition-colors hover:border-mute disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 16V4m0 0L7 9m5-5 5 5M5 14v5h14v-5" />
                  </svg>
                  {uploadingMods ? 'Uploading…' : 'Upload files'}
                </button>
              </div>
            )}
          </div>

          {updateError && (
            <p role="alert" className="mt-4 rounded-xl border border-accent/25 bg-accent/10 px-4 py-3 text-sm text-accent">
              {updateError}
            </p>
          )}

          {relaunchNotice}

          {profile.loader === 'Vanilla' ? (
            <div className="mt-5 flex items-start gap-3 rounded-xl border border-line bg-ink/20 p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-raised text-mute">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m12 3 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5" />
                </svg>
              </span>
              <div>
                <h3 className="font-medium text-snow">Plain Vanilla profile</h3>
                <p className="mt-1 text-sm leading-6 text-mute">
                  This profile launches standard Minecraft without Fabric. To use Fabric mods, create a Fabric profile.
                </p>
              </div>
            </div>
          ) : profile.mods.length === 0 && importedPackMods.length === 0 ? (
            <div className="mt-5 grid place-items-center rounded-xl border border-dashed border-line bg-ink/20 px-5 py-10 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-raised text-mute">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m12 3 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5" />
                </svg>
              </span>
              <h3 className="mt-3 font-medium text-snow">
                {profile.modpack ? 'Your pack is ready' : 'Start building your mod list'}
              </h3>
              <p className="mt-1 max-w-md text-sm leading-6 text-mute">
                {profile.modpack
                  ? 'The imported pack mods are ready. Add personal mods here to customize this profile.'
                  : 'Find performance, quality-of-life, and gameplay mods that match your Minecraft version.'}
              </p>
              <button
                onClick={() => setView('add')}
                disabled={!canEditMods}
                className="mt-4 rounded-lg border border-line px-4 py-2 text-sm font-semibold text-snow transition-colors hover:border-accent hover:text-accent"
              >
                Browse mods
              </button>
            </div>
          ) : (
            <div role="table" aria-label="Mods in this profile" className="mt-4 space-y-2.5">
              <div role="row" className="hidden items-center gap-4 px-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-mute sm:flex">
                <span role="columnheader" className="min-w-0 flex-1">Mod</span>
                <span role="columnheader" className="w-36">Version & status</span>
                <span role="columnheader" className="w-28 text-right">Controls</span>
              </div>
              <div className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
                {displayedMods.map(({ mod, index, fromPack }) => {
                  const version: ReturnType<typeof versionText> = fromPack
                    ? { text: mod.versionNumber ?? 'Included in modpack' }
                    : versionText(mod)
                  const enabled = mod.enabled !== false
                  const latest = !fromPack && mod.project ? versions[versionKey(mod.project)] : undefined
                  const targetVersion = !fromPack && mod.versionId ? mod.versionNumber : latest
                  const installedVersion = mod.project ? installedVersions[mod.project] : undefined
                  const isInstalled = !!installedVersion?.versionNumber
                  const upToDate = mod.versionId
                    ? installedVersion?.versionId === mod.versionId
                    : installedVersion?.versionNumber === latest
                  const projectId = mod.project
                  return (
                    <div
                      key={`${fromPack ? 'pack' : mod.project ?? mod.name}-${index}`}
                      role="row"
                      className={`group flex flex-wrap items-center gap-3 rounded-xl border border-line bg-ink/35 p-3 transition-colors hover:border-mute/70 hover:bg-raised/25 sm:gap-4 sm:px-4 ${
                        enabled ? '' : 'opacity-60'
                      }`}
                    >
                      <div role="cell" className="flex min-w-[14rem] flex-1 items-center gap-3">
                        <ModIcon name={mod.name} url={mod.icon} />
                        <div className="min-w-0 flex-1">
                          {projectId && !fromPack ? (
                            <button
                              onClick={() =>
                                setDetailTarget({
                                  projectId,
                                  projectIds: [projectId],
                                  title: mod.name,
                                  description: mod.why ?? '',
                                  iconUrl: mod.icon ?? null
                                })
                              }
                              className="block max-w-full truncate text-left font-semibold text-snow transition-colors hover:text-accent"
                            >
                              {mod.name}
                            </button>
                          ) : (
                            <p className="truncate font-semibold text-snow">{mod.name}</p>
                          )}
                          {mod.why && <p className="mt-0.5 truncate text-xs text-mute">{mod.why}</p>}
                        </div>
                      </div>

                      <div role="cell" className="min-w-[7.5rem] rounded-lg border border-line/70 bg-panel/55 px-3 py-2 sm:w-36">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-mute">
                          {mod.localFile ? 'Source file' : 'Version'}
                        </p>
                        <div className="mt-0.5 flex min-h-5 items-center gap-2">
                          <span
                            title={version.title}
                            className={`max-w-full truncate font-mono text-xs ${
                              version.unavailable ? 'text-accent' : 'text-snow'
                            }`}
                          >
                            {version.text}
                          </span>
                        </div>
                        {fromPack && (
                          <p className={`mt-0.5 text-[11px] font-medium ${enabled ? 'text-mute' : 'text-accent'}`}>
                            {enabled ? 'Included in modpack' : 'Disabled'}
                          </p>
                        )}
                        {isInstalled && targetVersion && (
                          enabled ? (
                            upToDate ? (
                              <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                Up to date
                              </p>
                            ) : (
                              <button
                                onClick={updateMods}
                                disabled={updatingMods || busy}
                                title={busy ? 'Close Minecraft before updating mods' : undefined}
                                className="mt-0.5 text-[11px] font-semibold text-accent transition-colors hover:text-snow disabled:opacity-60"
                              >
                                {updatingMods ? 'Updating…' : 'Update available'}
                              </button>
                            )
                          ) : (
                            <p className="mt-0.5 text-[11px] font-medium text-mute">Disabled</p>
                          )
                        )}
                      </div>

                      <div role="cell" className="ml-auto flex items-center justify-end gap-2">
                        <button
                          role="switch"
                          aria-checked={enabled}
                          aria-label={`${enabled ? 'Disable' : 'Enable'} ${mod.name}`}
                          title={enabled ? 'Disable mod' : 'Enable mod'}
                          onClick={() => fromPack ? setPackModEnabled(index, !enabled) : setModEnabled(index, !enabled)}
                          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                            enabled ? 'bg-accent' : 'bg-raised'
                          }`}
                        >
                          <span
                            className={`absolute top-1 h-5 w-5 rounded-full bg-snow shadow-sm transition-all ${
                              enabled ? 'left-[26px]' : 'left-1'
                            }`}
                          />
                        </button>
                        <button
                          onClick={() => fromPack ? removePackMod(index) : removeMod(index)}
                          aria-label={`Remove ${mod.name}`}
                          title={`Remove ${mod.name}`}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-mute transition-colors hover:bg-accent/10 hover:text-accent"
                        >
                          <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden
                          >
                            <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
