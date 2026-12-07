import { useEffect, useMemo, useState } from 'react'
import { Sidebar, type Page } from './components/Sidebar'
import { SignInDialog } from './components/SignInDialog'
import { TitleBar } from './components/TitleBar'
import { DEFAULT_SETTINGS, IDLE_GAME, type GameState } from './data/game'
import { BOLT_CLIENT, PVP_VERSIONS, type Profile } from './data/profiles'
import { PlayPage } from './pages/Play'
import { NewsPage } from './pages/News'
import { CosmeticsPage } from './pages/Cosmetics'
import { ProfilesPage } from './pages/Profiles'
import { SettingsPage } from './pages/Settings'

const LAST_PLAYED_KEY = 'lastPlayedProfile'
const PROFILE_RECENCY_KEY = 'profileRecency'

function readLastPlayed(): string | null {
  try {
    return localStorage.getItem(LAST_PLAYED_KEY)
  } catch {
    return null
  }
}

function readProfileRecency(): string[] {
  try {
    const saved = localStorage.getItem(PROFILE_RECENCY_KEY)
    if (saved) {
      const parsed: unknown = JSON.parse(saved)
      if (Array.isArray(parsed)) {
        return [...new Set(parsed.filter((id): id is string => typeof id === 'string' && /^[a-zA-Z0-9._-]{1,120}$/.test(id)))]
      }
    }
  } catch {
    // Fall back to the last launched profile if recency storage is unavailable.
  }
  const last = readLastPlayed()
  return last ? [last] : []
}

function writeProfileRecency(ids: string[]) {
  try {
    localStorage.setItem(PROFILE_RECENCY_KEY, JSON.stringify(ids))
  } catch {
    // Remembering profile order is a nice-to-have.
  }
}

function writeLastPlayed(id: string) {
  try {
    localStorage.setItem(LAST_PLAYED_KEY, id)
  } catch {
    // Storage can fail; remembering the last profile is a nice-to-have.
  }
}

function modIdentity(mod: Profile['mods'][number]): string {
  if (mod.project) return `project:${mod.project}`
  if (mod.localFile) return `file:${mod.localFile}`
  return `name:${mod.name}`
}

export default function App() {
  const [page, setPage] = useState<Page>('play')
  const [profileRecency, setProfileRecency] = useState<string[]>(readProfileRecency)
  useEffect(() => writeProfileRecency(profileRecency), [profileRecency])

  function rememberProfile(id: string) {
    if (id === BOLT_CLIENT.id) return
    setProfileRecency((previous) => [id, ...previous.filter((profileId) => profileId !== id)].slice(0, 101))
  }

  // Who is signed in. The tokens stay in the main process; we only get a name.
  const [account, setAccount] = useState<LauncherAccount | null>(null)
  const [signInOpen, setSignInOpen] = useState(false)
  useEffect(() => {
    window.launcher.auth.getAccount().then(setAccount)
  }, [])

  function signOut() {
    window.launcher.auth.signOut().then(() => setAccount(null))
  }

  // Settings live in the main process, which saves them to disk.
  const [settings, setSettings] = useState<LauncherSettings>(DEFAULT_SETTINGS)
  useEffect(() => {
    window.launcher.settings.get().then(setSettings)
  }, [])

  function changeSettings(patch: LauncherSettingsPatch) {
    window.launcher.settings.set(patch).then(setSettings)
  }

  // The developer offline account only exists when running with npm run dev.
  const canPlay = !!account || (import.meta.env.DEV && settings.devOffline.enabled)

  // Progress and state of the game that is starting or running.
  const [game, setGame] = useState<GameState>(IDLE_GAME)
  const [profilesWithNewMods, setProfilesWithNewMods] = useState<string[]>([])
  useEffect(() => {
    const stopProgress = window.launcher.game.onProgress((p) =>
      setGame({ status: p.stage === 'running' ? 'running' : 'working', message: p.message, percent: p.percent })
    )
    const stopExit = window.launcher.game.onExited(({ code, error }) => {
      setProfilesWithNewMods([])
      setGame(
        error
          ? { ...IDLE_GAME, error }
          : code !== null && code !== 0
            ? {
                ...IDLE_GAME,
                error: `Minecraft exited with code ${code}. Check bolt-launch.log in the profile's instance folder.`
              }
            : IDLE_GAME
      )
    })
    return () => {
      stopProgress()
      stopExit()
    }
  }, [])

  function play(profileId: string) {
    const profile = profiles.find((p) => p.id === profileId)
    if (!profile) return
    const activeMods = profile.mods.filter((mod) => mod.enabled !== false && mod.project)
    const packMods = profile.modpack?.mods
    const managedPackMods = packMods?.every((mod) => typeof mod.path === 'string')
      ? packMods.map((mod) => ({
          path: mod.path!,
          name: mod.name,
          ...(mod.version ? { version: mod.version } : {}),
          enabled: mod.enabled !== false
        }))
      : undefined
    rememberProfile(profile.id)
    writeLastPlayed(profile.id)
    setGame({ status: 'working', message: 'Starting…' })
    window.launcher.game
      .play({
        // Each Minecraft version of Bolt Client keeps its own worlds and settings.
        profileId: profile.kind === 'official' ? `pvp-${profile.mcVersion}` : profile.id,
        mcVersion: profile.mcVersion,
        loader: profile.loader === 'Fabric' ? 'fabric' : 'vanilla',
        loaderVersion: profile.modpack?.loaderVersion,
        modpack: !!profile.modpack,
        ...(managedPackMods ? { packMods: managedPackMods } : {}),
        includeModMenu: profile.id !== BOLT_CLIENT.id,
        includeBoltClientMod: profile.boltClientMod === true,
        mods:
          profile.loader === 'Fabric'
            ? activeMods.flatMap((mod) => (mod.project ? [mod.project] : []))
            : [],
        uploadedMods:
          profile.loader === 'Fabric'
            ? profile.mods.flatMap((mod) =>
                mod.localFile ? [{ localFile: mod.localFile, enabled: mod.enabled !== false }] : []
              )
            : [],
        modVersions:
          profile.loader === 'Fabric'
            ? Object.fromEntries(
                activeMods.flatMap((mod) => (mod.project && mod.versionId ? [[mod.project, mod.versionId]] : []))
              )
            : {}
      })
      .then((result) => {
        if (result.ok) return
        setGame({ ...IDLE_GAME, error: result.error })
        if (result.needsSignIn) window.launcher.auth.signOut().then(() => setAccount(null))
      })
      .catch((error) =>
        setGame({
          ...IDLE_GAME,
          error: error instanceof Error ? error.message : 'Could not start Minecraft.'
        })
      )
  }

  // Custom profiles are loaded from disk at startup and saved whenever they change.
  const [custom, setCustom] = useState<Profile[]>([])
  const [customLoaded, setCustomLoaded] = useState(false)
  useEffect(() => {
    window.launcher.profiles.get().then((list) => {
      setCustom(list)
      setCustomLoaded(true)
    })
  }, [])
  useEffect(() => {
    if (!customLoaded) return
    const timer = setTimeout(() => window.launcher.profiles.set(custom), 300)
    return () => clearTimeout(timer)
  }, [custom, customLoaded])

  // Bolt Client is one profile whose Minecraft version can be switched.
  const [boltVersion, setBoltVersion] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('boltClientVersion')
      return saved && PVP_VERSIONS.includes(saved) ? saved : PVP_VERSIONS[0]
    } catch {
      return PVP_VERSIONS[0]
    }
  })
  const boltClient = useMemo<Profile>(() => ({ ...BOLT_CLIENT, mcVersion: boltVersion }), [boltVersion])
  const profiles = useMemo(() => [boltClient, ...custom], [boltClient, custom])
  const profilesByRecency = useMemo(() => {
    const recentOrder = new Map(profileRecency.map((id, index) => [id, index]))
    const customProfiles = profiles
      .filter((profile) => profile.kind === 'custom')
      .map((profile, index) => ({ profile, index, recency: recentOrder.get(profile.id) }))
      .sort((a, b) => {
        if (a.recency === undefined && b.recency === undefined) return a.index - b.index
        if (a.recency === undefined) return 1
        if (b.recency === undefined) return -1
        return a.recency - b.recency
      })
      .map(({ profile }) => profile)
    return [...profiles.filter((profile) => profile.kind === 'official'), ...customProfiles]
  }, [profiles, profileRecency])

  function changeBoltVersion(version: string) {
    if (!PVP_VERSIONS.includes(version)) return
    setBoltVersion(version)
    try {
      localStorage.setItem('boltClientVersion', version)
    } catch {
      // Remembering the version is a nice-to-have.
    }
  }

  // Start on whatever the player launched last, or Bolt Client.
  const [selectedId, setSelectedId] = useState<string>(() => {
    const last = readLastPlayed()
    return last && !last.startsWith('pvp-') ? last : BOLT_CLIENT.id
  })
  const selected = profiles.find((p) => p.id === selectedId) ?? boltClient

  // "Launch game" on the Profiles page: make it the current profile and start it.
  function launchProfile(id: string, fromEditor = false) {
    setSelectedId(id)
    if (!fromEditor || !settings.stayOnProfileEditor) setPage('play')
    if (!canPlay) {
      rememberProfile(id)
      setSignInOpen(true)
      return
    }
    play(id)
  }

  function createProfile(profile: Profile): Profile {
    setCustom((list) => [...list, profile])
    setSelectedId(profile.id)
    rememberProfile(profile.id)
    return profile
  }

  function updateProfile(profile: Profile) {
    const previous = custom.find((item) => item.id === profile.id)
    if (game.status === 'running' && previous) {
      const previousMods = new Set(previous.mods.map(modIdentity))
      const addedMod = profile.mods.some((mod) => !previousMods.has(modIdentity(mod)))
      if (addedMod) {
        setProfilesWithNewMods((current) =>
          current.includes(profile.id) ? current : [...current, profile.id]
        )
      }
    }
    setCustom((list) => list.map((p) => (p.id === profile.id ? profile : p)))
  }

  function deleteProfile(id: string) {
    setCustom((list) => list.filter((p) => p.id !== id))
    setProfileRecency((previous) => previous.filter((profileId) => profileId !== id))
    if (id === selectedId) setSelectedId(BOLT_CLIENT.id)
  }

  return (
    <div className="flex h-full flex-col">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar
          page={page}
          onChange={setPage}
          account={account}
          onSignIn={() => setSignInOpen(true)}
          onSignOut={signOut}
        />
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {page === 'play' && (
            <PlayPage
              selected={selected}
              canPlay={canPlay}
              game={game}
              onPlay={play}
              onRequestSignIn={() => {
                rememberProfile(selected.id)
                setSignInOpen(true)
              }}
              onOpenProfiles={() => setPage('profiles')}
              onOpenNews={() => setPage('news')}
            />
          )}
          {page === 'news' && <NewsPage />}
          {page === 'cosmetics' && (
            <CosmeticsPage
              account={account}
              onAccountUpdate={setAccount}
              onSignIn={() => setSignInOpen(true)}
            />
          )}
          {page === 'profiles' && (
            <ProfilesPage
              profiles={profilesByRecency}
              initialSelectedId={selectedId}
              profilesLoaded={customLoaded}
              busy={game.status !== 'idle'}
              gameRunning={game.status === 'running'}
              profilesWithNewMods={profilesWithNewMods}
              onLaunch={launchProfile}
              onChangeVersion={changeBoltVersion}
              onCreate={createProfile}
              onUpdate={updateProfile}
              onDelete={deleteProfile}
            />
          )}
          {page === 'settings' && <SettingsPage settings={settings} onChange={changeSettings} />}
        </main>
      </div>

      {signInOpen && (
        <SignInDialog
          onDone={(a) => {
            setAccount(a)
            setSignInOpen(false)
          }}
          onClose={() => setSignInOpen(false)}
        />
      )}
    </div>
  )
}
