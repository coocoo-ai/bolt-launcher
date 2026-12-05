import { contextBridge, ipcRenderer, webUtils } from 'electron'

// Everything the UI is allowed to ask the main process for goes through here.
function listen<T>(channel: string, callback: (value: T) => void) {
  const handler = (_event: unknown, value: T) => callback(value)
  ipcRenderer.on(channel, handler)
  // Returns a function that stops listening.
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

contextBridge.exposeInMainWorld('launcher', {
  platform: process.platform,
  auth: {
    getAccount: () => ipcRenderer.invoke('auth:get-account'),
    signIn: () => ipcRenderer.invoke('auth:sign-in'),
    cancel: () => ipcRenderer.invoke('auth:cancel'),
    signOut: () => ipcRenderer.invoke('auth:sign-out'),
    onDeviceCode: (callback: (code: unknown) => void) => listen('auth:device-code', callback)
  },
  game: {
    play: (request: unknown) => ipcRenderer.invoke('game:play', request),
    onProgress: (callback: (progress: unknown) => void) => listen('game:progress', callback),
    onExited: (callback: (code: unknown) => void) => listen('game:exited', callback)
  },
  profiles: {
    get: () => ipcRenderer.invoke('profiles:get'),
    set: (profiles: unknown) => ipcRenderer.invoke('profiles:set', profiles),
    openFolder: (profileId: string) => ipcRenderer.invoke('profiles:open-folder', profileId),
    importMrpack: (request: unknown) => ipcRenderer.invoke('profiles:import-mrpack', request),
    cancelMrpackImport: (importId: string) => ipcRenderer.invoke('profiles:cancel-mrpack-import', importId)
  },
  mods: {
    uploadFiles: (profileId: string) => ipcRenderer.invoke('mods:upload-files', profileId),
    uploadDroppedFiles: (profileId: string, files: File[]) =>
      ipcRenderer.invoke('mods:upload-dropped-files', profileId, files.map((file) => webUtils.getPathForFile(file))),
    search: (request: unknown) => ipcRenderer.invoke('mods:search', request),
    icons: (request: unknown) => ipcRenderer.invoke('mods:icons', request),
    details: (request: unknown) => ipcRenderer.invoke('mods:details', request),
    versions: (request: unknown) => ipcRenderer.invoke('mods:versions', request),
    update: (request: unknown) => ipcRenderer.invoke('mods:update', request)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch: unknown) => ipcRenderer.invoke('settings:set', patch)
  },
  cosmetics: {
    getBalance: () => ipcRenderer.invoke('cosmetics:get-balance'),
    getEquipped: () => ipcRenderer.invoke('cosmetics:get-equipped'),
    getWardrobe: () => ipcRenderer.invoke('cosmetics:get-wardrobe'),
    equip: (cosmeticId: string) => ipcRenderer.invoke('cosmetics:equip', cosmeticId),
    unequip: (cosmeticId: string) => ipcRenderer.invoke('cosmetics:unequip', cosmeticId),
    getMinecraftCapes: () => ipcRenderer.invoke('cosmetics:get-minecraft-capes'),
    setMinecraftCape: (cape: MinecraftCape | null) => ipcRenderer.invoke('cosmetics:set-minecraft-cape', cape),
    getSkins: () => ipcRenderer.invoke('cosmetics:get-skins'),
    uploadSkin: (model: SkinModel) => ipcRenderer.invoke('cosmetics:upload-skin', model),
    applySkin: (skinId: string) => ipcRenderer.invoke('cosmetics:apply-skin', skinId),
    deleteSkin: (skinId: string) => ipcRenderer.invoke('cosmetics:delete-skin', skinId),
    getOutfits: () => ipcRenderer.invoke('cosmetics:get-outfits'),
    saveOutfit: (name: string, appearance: OutfitAppearance) =>
      ipcRenderer.invoke('cosmetics:save-outfit', name, appearance),
    updateOutfit: (outfitId: string, appearance: OutfitAppearance) =>
      ipcRenderer.invoke('cosmetics:update-outfit', outfitId, appearance),
    renameOutfit: (outfitId: string, name: string) =>
      ipcRenderer.invoke('cosmetics:rename-outfit', outfitId, name),
    deleteOutfit: (outfitId: string) => ipcRenderer.invoke('cosmetics:delete-outfit', outfitId),
    applyOutfit: (outfitId: string) => ipcRenderer.invoke('cosmetics:apply-outfit', outfitId),
    getSnapshot: (cacheKey: string) => ipcRenderer.invoke('cosmetics:get-snapshot', cacheKey),
    captureSnapshot: (
      cacheKey: string,
      bounds: { x: number; y: number; width: number; height: number }
    ) => ipcRenderer.invoke('cosmetics:capture-preview', { cacheKey, bounds })
  },
  news: {
    get: () => ipcRenderer.invoke('news:get'),
    publisher: () => ipcRenderer.invoke('news:publisher'),
    connect: (token: string) => ipcRenderer.invoke('news:connect', token),
    disconnect: () => ipcRenderer.invoke('news:disconnect'),
    publish: (post: unknown) => ipcRenderer.invoke('news:publish', post)
  }
})
