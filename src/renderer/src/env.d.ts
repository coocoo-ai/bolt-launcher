/// <reference types="vite/client" />
export {}

declare global {
  interface LauncherAccount {
    name: string
    uuid: string
    skinUrl?: string
    skinModel?: 'slim' | 'classic'
  }

  interface DeviceCodeInfo {
    userCode: string
    verificationUri: string
    expiresIn: number
  }

  type SignInResult =
    | { ok: true; account: LauncherAccount }
    | { ok: false; error: string; cancelled: boolean }

  interface GameProgress {
    stage: 'account' | 'game' | 'java' | 'fabric' | 'mods' | 'launching' | 'running'
    message: string
    percent?: number
  }

  type PlayResult = { ok: true } | { ok: false; error: string; needsSignIn: boolean }

  interface LauncherSettings {
    memoryGb: number
    closeOnLaunch: boolean
    stayOnProfileEditor: boolean
    resolution: { width: number; height: number; fullscreen: boolean }
    syncSettings: {
      gameOptions: boolean
      multiplayerServers: boolean
      resourcePacks: boolean
      creativeHotbars: boolean
      worlds: boolean
    }
    devOffline: { enabled: boolean; username: string }
  }

  interface LauncherSettingsPatch {
    memoryGb?: number
    closeOnLaunch?: boolean
    stayOnProfileEditor?: boolean
    resolution?: Partial<LauncherSettings['resolution']>
    syncSettings?: Partial<LauncherSettings['syncSettings']>
    devOffline?: Partial<LauncherSettings['devOffline']>
  }

  interface ModSearchHit {
    id: string
    slug: string
    title: string
    author: string
    description: string
    downloads: number
    iconUrl: string | null
    updated: string
  }

  interface ModVersionInfo {
    id: string
    versionNumber: string
    name: string
    versionType: 'release' | 'beta' | 'alpha'
    datePublished: string
  }

  type ModDetailsResult =
    | { ok: true; title: string; description: string; versions: ModVersionInfo[] }
    | { ok: false; error: string }

  interface InstalledModVersion {
    versionNumber: string
    versionId?: string
  }

  type ModVersionsResult =
    | { ok: true; versions: Record<string, string | null>; installed: Record<string, InstalledModVersion> }
    | { ok: false; error: string }

  type ModUpdateResult =
    | { ok: true; versions: Record<string, string>; versionIds: Record<string, string>; skipped: string[] }
    | { ok: false; error: string }

  type ModSearchResult = { ok: true; hits: ModSearchHit[]; total: number } | { ok: false; error: string }

  type ModIconsResult = { ok: true; icons: Record<string, string> } | { ok: false; error: string }
  type ModUploadResult =
    | { ok: true; mods: Array<{ name: string; why: string; localFile: string }> }
    | { ok: false; error: string }

  interface EquippedCosmetic {
    id: string
    slot: string
    assetUrl: string
  }

  interface OwnedCosmetic extends EquippedCosmetic {
    equipped: boolean
  }

  interface MinecraftCape {
    id: string
    name: string
    assetUrl: string
  }

  type SkinModel = 'slim' | 'classic'

  interface SavedSkin {
    id: string
    name: string
    model: SkinModel
    textureUrl?: string
    dataUrl: string
  }

  interface OutfitAppearance {
    skinId: string | null
    skinUrl: string | null
    skinModel: SkinModel | null
    capeId: string | null
    wingsId: string | null
  }

  interface SavedOutfit extends OutfitAppearance {
    id: string
    name: string
    updatedAt: number
  }

  type EquippedCosmeticsResult =
    | { ok: true; cosmetics: EquippedCosmetic[] }
    | { ok: false; error: string }

  type CosmeticWardrobeResult =
    | { ok: true; cosmetics: OwnedCosmetic[] }
    | { ok: false; error: string }

  type MinecraftCapeWardrobeResult =
    | { ok: true; capes: MinecraftCape[]; equippedCapeId: string | null }
    | { ok: false; error: string }

  type BoltBalanceResult = { ok: true; balance: number } | { ok: false; error: string }

  type CosmeticActionResult = { ok: true } | { ok: false; error: string }
  type SkinLibraryResult = { ok: true; skins: SavedSkin[] } | { ok: false; error: string }
  type SkinUploadResult =
    | { ok: true; skin: SavedSkin }
    | { ok: false; cancelled: true }
    | { ok: false; cancelled: false; error: string }
  type SkinApplyResult =
    | { ok: true; account: LauncherAccount }
    | { ok: false; error: string; account?: LauncherAccount }
  type OutfitListResult = { ok: true; outfits: SavedOutfit[] } | { ok: false; error: string }
  type OutfitResult = { ok: true; outfit: SavedOutfit } | { ok: false; error: string }
  type OutfitApplyResult =
    | { ok: true; account: LauncherAccount | null }
    | { ok: false; error: string; account?: LauncherAccount }

  type MrpackImportResult =
    | { ok: true; name: string; mcVersion: string; loaderVersion: string; modCount: number; mods: { name: string; version?: string }[] }
    | { ok: false; cancelled: boolean; error?: string }

  interface NewsPost {
    id: string
    title: string
    date: string
    author: string
    tag: string
    summary: string
    body: string
    link: string | null
  }

  interface NewsFeed {
    version: 1
    lastUpdated: string
    posts: NewsPost[]
  }

  interface NewsPostDraft {
    title: string
    tag: 'Update' | 'Notice' | 'Message'
    summary: string
    body: string
    link?: string
  }

  type NewsFeedResult = { ok: true; feed: NewsFeed } | { ok: false; error: string }
  type NewsPublisherResult =
    | { ok: true; connected: boolean; login?: string }
    | { ok: false; error: string }
  type NewsConnectResult = { ok: true; login: string } | { ok: false; error: string }
  type NewsActionResult = { ok: true } | { ok: false; error: string }
  type NewsPublishResult = { ok: true; post: NewsPost } | { ok: false; error: string }

  interface Window {
    launcher: {
      platform: string
      auth: {
        getAccount: () => Promise<LauncherAccount | null>
        signIn: () => Promise<SignInResult>
        cancel: () => Promise<void>
        signOut: () => Promise<void>
        onDeviceCode: (callback: (code: DeviceCodeInfo) => void) => () => void
      }
      game: {
        play: (request: {
          profileId: string
          mcVersion: string
          loader: 'fabric' | 'vanilla'
          loaderVersion?: string
          modpack?: boolean
          packMods?: Array<{ path: string; name: string; version?: string; enabled: boolean }>
          includeModMenu?: boolean
          includeBoltClientMod?: boolean
          mods: string[]
          uploadedMods?: Array<{ localFile: string; enabled: boolean }>
          modVersions?: Record<string, string>
        }) => Promise<PlayResult>
        onProgress: (callback: (progress: GameProgress) => void) => () => void
        onExited: (callback: (result: { code: number | null; error?: string }) => void) => () => void
      }
      profiles: {
        get: () => Promise<import('./data/profiles').Profile[]>
        set: (profiles: import('./data/profiles').Profile[]) => Promise<void>
        openFolder: (profileId: string) => Promise<{ ok: boolean; error?: string }>
        importMrpack: (request: { profileId: string; importId: string; includeBoltClientMod?: boolean }) => Promise<MrpackImportResult>
        cancelMrpackImport: (importId: string) => Promise<void>
      }
      mods: {
        uploadFiles: (profileId: string) => Promise<ModUploadResult>
        uploadDroppedFiles: (profileId: string, files: File[]) => Promise<ModUploadResult>
        search: (request: { query: string; mcVersion: string; offset: number }) => Promise<ModSearchResult>
        icons: (request: { projects: string[] }) => Promise<ModIconsResult>
        details: (request: { projectId: string; mcVersion: string }) => Promise<ModDetailsResult>
        versions: (request: { profileId: string; projects: string[]; mcVersion: string }) => Promise<ModVersionsResult>
        update: (request: {
          profileId: string
          projects: string[]
          modVersions?: Record<string, string>
          mcVersion: string
          includeSupportMods?: boolean
          includeModMenu?: boolean
        }) => Promise<ModUpdateResult>
      }
      settings: {
        get: () => Promise<LauncherSettings>
        set: (patch: LauncherSettingsPatch) => Promise<LauncherSettings>
      }
      cosmetics: {
        getBalance: () => Promise<BoltBalanceResult>
        getEquipped: () => Promise<EquippedCosmeticsResult>
        getWardrobe: () => Promise<CosmeticWardrobeResult>
        equip: (cosmeticId: string) => Promise<CosmeticActionResult>
        unequip: (cosmeticId: string) => Promise<CosmeticActionResult>
        getMinecraftCapes: () => Promise<MinecraftCapeWardrobeResult>
        setMinecraftCape: (cape: MinecraftCape | null) => Promise<CosmeticActionResult>
        getSkins: () => Promise<SkinLibraryResult>
        uploadSkin: (model: SkinModel) => Promise<SkinUploadResult>
        applySkin: (skinId: string) => Promise<SkinApplyResult>
        deleteSkin: (skinId: string) => Promise<CosmeticActionResult>
        getOutfits: () => Promise<OutfitListResult>
        saveOutfit: (name: string, appearance: OutfitAppearance) => Promise<OutfitResult>
        updateOutfit: (outfitId: string, appearance: OutfitAppearance) => Promise<OutfitResult>
        renameOutfit: (outfitId: string, name: string) => Promise<OutfitResult>
        deleteOutfit: (outfitId: string) => Promise<CosmeticActionResult>
        applyOutfit: (outfitId: string) => Promise<OutfitApplyResult>
        getSnapshot: (cacheKey: string) => Promise<string | null>
        captureSnapshot: (
          cacheKey: string,
          bounds: { x: number; y: number; width: number; height: number }
        ) => Promise<string>
      }
      news: {
        get: () => Promise<NewsFeedResult>
        publisher: () => Promise<NewsPublisherResult>
        connect: (token: string) => Promise<NewsConnectResult>
        disconnect: () => Promise<NewsActionResult>
        publish: (post: NewsPostDraft) => Promise<NewsPublishResult>
      }
    }
  }
}
