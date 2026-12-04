import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app, BrowserWindow, dialog, ipcMain, nativeImage } from 'electron'
import type { OpenDialogOptions } from 'electron'
import { applyMinecraftSkin, getAccount } from '../auth/service'
import {
  equipCosmetic,
  fetchBoltBalance,
  fetchCosmeticWardrobe,
  fetchEquippedCosmetics,
  fetchMinecraftCapeWardrobe,
  setMinecraftCape,
  unequipCosmetic
} from '../cosmetics'
import {
  getSavedOutfit,
  listSavedOutfits,
  listSavedSkins,
  markSkinApplied,
  renameOutfit,
  removeSavedOutfit,
  removeSavedSkin,
  saveOutfit,
  saveUploadedSkin,
  savedSkin,
  savedSkinImage,
  updateOutfit,
  type SkinModel
} from './library'

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const UUID = /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not load cosmetics.'
}

async function signedInPlayerUuid(): Promise<string> {
  const account = await getAccount()
  if (!account || !UUID.test(account.uuid)) throw new Error('Sign in with your Minecraft account first.')
  return account.uuid
}

function isSkinModel(value: unknown): value is SkinModel {
  return value === 'slim' || value === 'classic'
}

async function changeSkinForOutfit(playerUuid: string, outfitId: string) {
  const outfit = getSavedOutfit(playerUuid, outfitId)
  if (!outfit) throw new Error('The saved outfit no longer exists.')
  if (!outfit.skinId && !outfit.skinUrl) return null

  const localSkin = outfit.skinId ? savedSkin(playerUuid, outfit.skinId) : null
  if (localSkin) {
    const account = await applyMinecraftSkin(
      { png: savedSkinImage(playerUuid, localSkin.id) },
      localSkin.model
    )
    markSkinApplied(playerUuid, localSkin.id, account.skinUrl)
    return account
  }
  if (!outfit.skinUrl) throw new Error('The saved outfit skin is no longer available.')
  return applyMinecraftSkin({ url: outfit.skinUrl }, outfit.skinModel ?? 'classic')
}

function snapshotFile(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 512) {
    throw new Error('Invalid preview snapshot key.')
  }
  const hash = createHash('sha256').update(value).digest('hex')
  return join(app.getPath('userData'), 'cosmetic-previews', `${hash}.png`)
}

function readSnapshot(file: string): string | null {
  if (!existsSync(file)) return null
  const data = readFileSync(file)
  if (!data.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    console.warn('Ignoring an invalid cached cosmetic preview snapshot.')
    return null
  }
  const image = nativeImage.createFromBuffer(data)
  if (image.isEmpty()) {
    console.warn('Ignoring an unreadable cached cosmetic preview snapshot.')
    return null
  }
  return image.toDataURL()
}

function captureBounds(value: unknown): { x: number; y: number; width: number; height: number } {
  if (!value || typeof value !== 'object') throw new Error('Invalid preview snapshot bounds.')
  const bounds = value as Record<string, unknown>
  const { x, y, width, height } = bounds
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    ![x, y, width, height].every(Number.isFinite) ||
    x < 0 ||
    y < 0 ||
    width < 1 ||
    height < 1 ||
    width > 800 ||
    height > 500
  ) {
    throw new Error('Invalid preview snapshot bounds.')
  }
  return { x, y, width, height }
}

function captureRequest(value: unknown): {
  cacheKey: string
  bounds: { x: number; y: number; width: number; height: number }
} {
  if (!value || typeof value !== 'object') throw new Error('Invalid preview snapshot request.')
  const request = value as Record<string, unknown>
  if (typeof request.cacheKey !== 'string') throw new Error('Invalid preview snapshot key.')
  return {
    cacheKey: request.cacheKey,
    bounds: captureBounds(request.bounds)
  }
}

export function registerCosmeticsIpc(): void {
  ipcMain.handle('cosmetics:get-skins', async () => {
    try {
      return { ok: true, skins: listSavedSkins(await signedInPlayerUuid()) }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:upload-skin', async (event, model: unknown) => {
    try {
      if (!isSkinModel(model)) throw new Error('Choose a skin model first.')
      const parent = BrowserWindow.fromWebContents(event.sender)
      const options: OpenDialogOptions = {
        title: 'Choose a Minecraft skin',
        buttonLabel: 'Save skin',
        filters: [{ name: 'PNG skin images', extensions: ['png'] }],
        properties: ['openFile']
      }
      const selection = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options)
      if (selection.canceled) return { ok: false, cancelled: true }
      const filePath = selection.filePaths[0]
      if (!filePath) throw new Error('No skin file was selected.')
      const skin = saveUploadedSkin(await signedInPlayerUuid(), filePath, model)
      return { ok: true, skin }
    } catch (error) {
      return { ok: false, cancelled: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:apply-skin', async (_event, skinId: unknown) => {
    let updatedAccount: Awaited<ReturnType<typeof applyMinecraftSkin>> | null = null
    try {
      if (typeof skinId !== 'string') throw new Error('Invalid saved skin ID.')
      const playerUuid = await signedInPlayerUuid()
      const skin = savedSkin(playerUuid, skinId)
      if (!skin) throw new Error('The saved skin no longer exists.')
      updatedAccount = await applyMinecraftSkin({ png: savedSkinImage(playerUuid, skin.id) }, skin.model)
      markSkinApplied(playerUuid, skin.id, updatedAccount.skinUrl)
      return { ok: true, account: updatedAccount }
    } catch (error) {
      return {
        ok: false,
        error: errorMessage(error),
        ...(updatedAccount ? { account: updatedAccount } : {})
      }
    }
  })

  ipcMain.handle('cosmetics:delete-skin', async (_event, skinId: unknown) => {
    try {
      if (typeof skinId !== 'string') throw new Error('Invalid saved skin ID.')
      removeSavedSkin(await signedInPlayerUuid(), skinId)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:get-outfits', async () => {
    try {
      return { ok: true, outfits: listSavedOutfits(await signedInPlayerUuid()) }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:save-outfit', async (_event, name: unknown, appearance: unknown) => {
    try {
      const outfit = saveOutfit(await signedInPlayerUuid(), name, appearance)
      return { ok: true, outfit }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle(
    'cosmetics:update-outfit',
    async (_event, outfitId: unknown, appearance: unknown) => {
      try {
        if (typeof outfitId !== 'string') throw new Error('Invalid outfit ID.')
        const outfit = updateOutfit(await signedInPlayerUuid(), outfitId, appearance)
        return { ok: true, outfit }
      } catch (error) {
        return { ok: false, error: errorMessage(error) }
      }
    }
  )

  ipcMain.handle('cosmetics:rename-outfit', async (_event, outfitId: unknown, name: unknown) => {
    try {
      if (typeof outfitId !== 'string') throw new Error('Invalid outfit ID.')
      const outfit = renameOutfit(await signedInPlayerUuid(), outfitId, name)
      return { ok: true, outfit }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:delete-outfit', async (_event, outfitId: unknown) => {
    try {
      if (typeof outfitId !== 'string') throw new Error('Invalid outfit ID.')
      removeSavedOutfit(await signedInPlayerUuid(), outfitId)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:apply-outfit', async (_event, outfitId: unknown) => {
    let updatedAccount: Awaited<ReturnType<typeof getAccount>> = null
    try {
      if (typeof outfitId !== 'string') throw new Error('Invalid outfit ID.')
      const playerUuid = await signedInPlayerUuid()
      const outfit = getSavedOutfit(playerUuid, outfitId)
      if (!outfit) throw new Error('The saved outfit no longer exists.')
      updatedAccount = await changeSkinForOutfit(playerUuid, outfitId)
      try {
        const wardrobe = await fetchCosmeticWardrobe()
        for (const [slot, selectedId] of [['cape', outfit.capeId], ['wings', outfit.wingsId]] as const) {
          const equippedInSlot = wardrobe.filter((cosmetic) => cosmetic.slot === slot && cosmetic.equipped)
          if (selectedId) {
            await equipCosmetic(selectedId)
          } else {
            for (const cosmetic of equippedInSlot) await unequipCosmetic(cosmetic.id)
          }
        }
      } catch (error) {
        return {
          ok: false,
          error: `${updatedAccount ? 'Skin applied, but ' : ''}could not update cosmetics: ${errorMessage(error)}`,
          ...(updatedAccount ? { account: updatedAccount } : {})
        }
      }
      return { ok: true, account: updatedAccount ?? await getAccount() }
    } catch (error) {
      return {
        ok: false,
        error: errorMessage(error),
        ...(updatedAccount ? { account: updatedAccount } : {})
      }
    }
  })

  ipcMain.handle('cosmetics:get-balance', async () => {
    try {
      return { ok: true, balance: await fetchBoltBalance() }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:get-equipped', async () => {
    try {
      return { ok: true, cosmetics: await fetchEquippedCosmetics() }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:get-wardrobe', async () => {
    try {
      return { ok: true, cosmetics: await fetchCosmeticWardrobe() }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:get-minecraft-capes', async () => {
    try {
      return { ok: true, ...await fetchMinecraftCapeWardrobe() }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:set-minecraft-cape', async (_event, cape: unknown) => {
    try {
      if (cape === null) {
        await setMinecraftCape(null)
        return { ok: true }
      }
      if (!cape || typeof cape !== 'object') throw new Error('Choose a Minecraft cape.')
      const value = cape as Record<string, unknown>
      if (typeof value.id !== 'string' || typeof value.name !== 'string' || typeof value.assetUrl !== 'string') {
        throw new Error('Choose a valid Minecraft cape.')
      }
      await setMinecraftCape({ id: value.id, name: value.name, assetUrl: value.assetUrl })
      return { ok: true }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:equip', async (_event, cosmeticId: unknown) => {
    try {
      if (typeof cosmeticId !== 'string') throw new Error('Invalid cosmetic ID.')
      await equipCosmetic(cosmeticId)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:unequip', async (_event, cosmeticId: unknown) => {
    try {
      if (typeof cosmeticId !== 'string') throw new Error('Invalid cosmetic ID.')
      await unequipCosmetic(cosmeticId)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  ipcMain.handle('cosmetics:get-snapshot', (_event, cacheKey: unknown) =>
    readSnapshot(snapshotFile(cacheKey))
  )

  ipcMain.handle('cosmetics:capture-preview', async (event, value: unknown) => {
    const request = captureRequest(value)
    const file = snapshotFile(request.cacheKey)
    const cached = readSnapshot(file)
    if (cached) return cached

    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window || window.isDestroyed()) throw new Error('Could not capture the cosmetic preview.')

    const [contentWidth, contentHeight] = window.getContentSize()
    if (
      request.bounds.x + request.bounds.width > contentWidth ||
      request.bounds.y + request.bounds.height > contentHeight
    ) {
      throw new Error('Cosmetic preview is outside the launcher window.')
    }

    const image = await event.sender.capturePage()
    const imageSize = image.getSize()
    if (imageSize.width < 1 || imageSize.height < 1) {
      throw new Error('Could not capture the cosmetic preview.')
    }
    const scaleX = imageSize.width / contentWidth
    const scaleY = imageSize.height / contentHeight
    const left = Math.round(request.bounds.x * scaleX)
    const top = Math.round(request.bounds.y * scaleY)
    const right = Math.round((request.bounds.x + request.bounds.width) * scaleX)
    const bottom = Math.round((request.bounds.y + request.bounds.height) * scaleY)
    const cropped = image.crop({
      x: left,
      y: top,
      width: Math.max(1, right - left),
      height: Math.max(1, bottom - top)
    })
    const png = cropped.resize({ width: 360, height: 220, quality: 'best' }).toPNG()
    mkdirSync(join(app.getPath('userData'), 'cosmetic-previews'), { recursive: true })
    writeFileSync(file, png)
    return `data:image/png;base64,${png.toString('base64')}`
  })
}
