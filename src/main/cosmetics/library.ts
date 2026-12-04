import { randomUUID } from 'crypto'
import { app, nativeImage } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { basename, extname, join } from 'path'

export type SkinModel = 'slim' | 'classic'

export interface SavedSkin {
  id: string
  name: string
  model: SkinModel
  textureUrl?: string
}

export interface SkinLibraryItem extends SavedSkin {
  dataUrl: string
}

export interface OutfitAppearance {
  skinId: string | null
  skinUrl: string | null
  skinModel: SkinModel | null
  capeId: string | null
  wingsId: string | null
}

export interface SavedOutfit extends OutfitAppearance {
  id: string
  name: string
  updatedAt: number
}

interface Library {
  skins: SavedSkin[]
  outfits: SavedOutfit[]
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const UUID = /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const COSMETIC_ID = /^[a-zA-Z0-9._-]{1,120}$/
const SAFE_TEXTURE_URL = /^https:\/\/textures\.minecraft\.net\/texture\/[a-f0-9]{32,128}$/i
const MAX_SKIN_BYTES = 2 * 1024 * 1024
const MAX_SKINS = 50
const MAX_OUTFITS = 50

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSkinModel(value: unknown): value is SkinModel {
  return value === 'slim' || value === 'classic'
}

function accountDirectory(playerUuid: string): string {
  if (!UUID.test(playerUuid)) throw new Error('The signed-in Minecraft account has an invalid ID.')
  return join(app.getPath('userData'), 'cosmetics', playerUuid.replace(/-/g, '').toLowerCase())
}

function libraryFile(playerUuid: string): string {
  return join(accountDirectory(playerUuid), 'library.json')
}

function skinFile(playerUuid: string, skinId: string): string {
  if (!ID.test(skinId)) throw new Error('Invalid saved skin ID.')
  return join(accountDirectory(playerUuid), 'skins', `${skinId}.png`)
}

function validateSkinImage(image: Buffer): void {
  if (
    image.length < PNG_SIGNATURE.length ||
    image.length > MAX_SKIN_BYTES ||
    !image.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  ) {
    throw new Error('Choose a PNG skin image no larger than 2 MB.')
  }
  const decoded = nativeImage.createFromBuffer(image)
  const { width, height } = decoded.getSize()
  if (decoded.isEmpty() || width !== 64 || height !== 64) {
    throw new Error('Minecraft skins must be 64 × 64 PNG images.')
  }
}

function parseSkin(value: unknown): SavedSkin {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !ID.test(value.id) ||
    typeof value.name !== 'string' ||
    value.name.length < 1 ||
    value.name.length > 64 ||
    !isSkinModel(value.model) ||
    (value.textureUrl !== undefined &&
      (typeof value.textureUrl !== 'string' || !SAFE_TEXTURE_URL.test(value.textureUrl)))
  ) {
    throw new Error('Saved skin library contains invalid data.')
  }
  return {
    id: value.id,
    name: value.name,
    model: value.model,
    ...(typeof value.textureUrl === 'string' ? { textureUrl: value.textureUrl } : {})
  }
}

function parseOutfit(value: unknown): SavedOutfit {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !ID.test(value.id) ||
    typeof value.name !== 'string' ||
    value.name.length < 1 ||
    value.name.length > 48 ||
    typeof value.updatedAt !== 'number' ||
    !Number.isSafeInteger(value.updatedAt) ||
    !(
      value.skinId === null ||
      value.skinId === undefined ||
      (typeof value.skinId === 'string' && ID.test(value.skinId))
    ) ||
    !(
      value.skinUrl === null ||
      value.skinUrl === undefined ||
      (typeof value.skinUrl === 'string' && SAFE_TEXTURE_URL.test(value.skinUrl))
    ) ||
    !(
      value.skinModel === null ||
      value.skinModel === undefined ||
      isSkinModel(value.skinModel)
    ) ||
    !(
      value.capeId === null ||
      value.capeId === undefined ||
      (typeof value.capeId === 'string' && COSMETIC_ID.test(value.capeId))
    ) ||
    !(
      value.wingsId === null ||
      value.wingsId === undefined ||
      (typeof value.wingsId === 'string' && COSMETIC_ID.test(value.wingsId))
    )
  ) {
    throw new Error('Saved outfit list contains invalid data.')
  }

  return {
    id: value.id,
    name: value.name,
    skinId: typeof value.skinId === 'string' ? value.skinId : null,
    skinUrl: typeof value.skinUrl === 'string' ? value.skinUrl : null,
    skinModel: isSkinModel(value.skinModel) ? value.skinModel : null,
    capeId: typeof value.capeId === 'string' ? value.capeId : null,
    wingsId: typeof value.wingsId === 'string' ? value.wingsId : null,
    updatedAt: value.updatedAt
  }
}

function readLibrary(playerUuid: string): Library {
  const file = libraryFile(playerUuid)
  if (!existsSync(file)) return { skins: [], outfits: [] }

  let value: unknown
  try {
    value = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw new Error('Could not read the saved cosmetics library.')
  }
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !Array.isArray(value.skins) ||
    value.skins.length > MAX_SKINS ||
    !Array.isArray(value.outfits) ||
    value.outfits.length > MAX_OUTFITS
  ) {
    throw new Error('Saved cosmetics library contains invalid data.')
  }
  return {
    skins: value.skins.map(parseSkin),
    outfits: value.outfits.map(parseOutfit)
  }
}

function writeLibrary(playerUuid: string, library: Library): void {
  const directory = accountDirectory(playerUuid)
  mkdirSync(directory, { recursive: true })
  writeFileSync(libraryFile(playerUuid), JSON.stringify({ version: 1, ...library }, null, 2))
}

function parseAppearance(value: unknown): OutfitAppearance {
  if (!isRecord(value)) throw new Error('Invalid outfit appearance.')
  const skinId = value.skinId === null || value.skinId === undefined ? null : value.skinId
  const skinUrl = value.skinUrl === null || value.skinUrl === undefined ? null : value.skinUrl
  const skinModel = value.skinModel === null || value.skinModel === undefined ? null : value.skinModel
  const capeId = value.capeId === null || value.capeId === undefined ? null : value.capeId
  const wingsId = value.wingsId === null || value.wingsId === undefined ? null : value.wingsId
  if (
    !(skinId === null || (typeof skinId === 'string' && ID.test(skinId))) ||
    !(skinUrl === null || (typeof skinUrl === 'string' && SAFE_TEXTURE_URL.test(skinUrl))) ||
    !(skinModel === null || isSkinModel(skinModel)) ||
    !(capeId === null || (typeof capeId === 'string' && COSMETIC_ID.test(capeId))) ||
    !(wingsId === null || (typeof wingsId === 'string' && COSMETIC_ID.test(wingsId)))
  ) {
    throw new Error('Invalid outfit appearance.')
  }
  return {
    skinId,
    skinUrl,
    skinModel,
    capeId,
    wingsId
  }
}

function normalizedName(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') throw new Error('Enter a name.')
  const name = value.trim()
  if (!name || name.length > maxLength || /[\u0000-\u001f]/.test(name)) {
    throw new Error(`Name must be between 1 and ${maxLength} characters.`)
  }
  return name
}

export function listSavedSkins(playerUuid: string): SkinLibraryItem[] {
  return readLibrary(playerUuid).skins.map((skin) => {
    const file = skinFile(playerUuid, skin.id)
    if (!existsSync(file)) throw new Error(`The image for “${skin.name}” is missing.`)
    const image = readFileSync(file)
    validateSkinImage(image)
    return { ...skin, dataUrl: `data:image/png;base64,${image.toString('base64')}` }
  })
}

export function saveUploadedSkin(playerUuid: string, sourcePath: string, model: SkinModel): SkinLibraryItem {
  if (typeof sourcePath !== 'string' || sourcePath.length < 1 || sourcePath.length > 4096) {
    throw new Error('Invalid skin file.')
  }
  if (extname(sourcePath).toLowerCase() !== '.png') {
    throw new Error('Choose a PNG skin image.')
  }
  const fileInfo = statSync(sourcePath)
  if (!fileInfo.isFile() || fileInfo.size > MAX_SKIN_BYTES) {
    throw new Error('Choose a PNG skin image no larger than 2 MB.')
  }

  const image = readFileSync(sourcePath)
  validateSkinImage(image)
  const library = readLibrary(playerUuid)
  if (library.skins.length >= MAX_SKINS) throw new Error(`You can save up to ${MAX_SKINS} skins.`)

  const id = randomUUID()
  const file = skinFile(playerUuid, id)
  mkdirSync(join(accountDirectory(playerUuid), 'skins'), { recursive: true })
  writeFileSync(file, image, { flag: 'wx' })
  const rawName = basename(sourcePath, extname(sourcePath)).replace(/\s+/g, ' ').trim()
  const skin: SavedSkin = {
    id,
    name: normalizedName(rawName || `Skin ${library.skins.length + 1}`, 64),
    model
  }
  library.skins.push(skin)
  try {
    writeLibrary(playerUuid, library)
  } catch (error) {
    rmSync(file, { force: true })
    throw error
  }
  return { ...skin, dataUrl: `data:image/png;base64,${image.toString('base64')}` }
}

export function savedSkin(playerUuid: string, skinId: string): SavedSkin | null {
  return readLibrary(playerUuid).skins.find((skin) => skin.id === skinId) ?? null
}

export function savedSkinImage(playerUuid: string, skinId: string): Buffer {
  const file = skinFile(playerUuid, skinId)
  if (!existsSync(file)) throw new Error('The saved skin image is missing.')
  const image = readFileSync(file)
  validateSkinImage(image)
  return image
}

export function markSkinApplied(playerUuid: string, skinId: string, textureUrl: string): void {
  if (!SAFE_TEXTURE_URL.test(textureUrl)) throw new Error('Minecraft returned an invalid skin URL.')
  const library = readLibrary(playerUuid)
  const index = library.skins.findIndex((skin) => skin.id === skinId)
  if (index < 0) throw new Error('The saved skin no longer exists.')
  library.skins[index] = { ...library.skins[index], textureUrl }
  writeLibrary(playerUuid, library)
}

export function removeSavedSkin(playerUuid: string, skinId: string): void {
  const library = readLibrary(playerUuid)
  const skin = library.skins.find((entry) => entry.id === skinId)
  if (!skin) throw new Error('The saved skin no longer exists.')
  library.skins = library.skins.filter((entry) => entry.id !== skinId)
  library.outfits = library.outfits.map((outfit) =>
    outfit.skinId === skinId ? { ...outfit, skinId: null } : outfit
  )
  writeLibrary(playerUuid, library)
  rmSync(skinFile(playerUuid, skinId), { force: true })
}

export function listSavedOutfits(playerUuid: string): SavedOutfit[] {
  return readLibrary(playerUuid).outfits
}

export function saveOutfit(playerUuid: string, name: unknown, appearanceValue: unknown): SavedOutfit {
  const library = readLibrary(playerUuid)
  if (library.outfits.length >= MAX_OUTFITS) throw new Error(`You can save up to ${MAX_OUTFITS} outfits.`)
  const appearance = parseAppearance(appearanceValue)
  if (appearance.skinId && !library.skins.some((skin) => skin.id === appearance.skinId)) {
    throw new Error('The selected skin is not in your saved skins.')
  }
  const outfit: SavedOutfit = {
    id: randomUUID(),
    name: normalizedName(name, 48),
    ...appearance,
    updatedAt: Date.now()
  }
  library.outfits.push(outfit)
  writeLibrary(playerUuid, library)
  return outfit
}

export function updateOutfit(
  playerUuid: string,
  outfitId: string,
  appearanceValue: unknown
): SavedOutfit {
  if (!ID.test(outfitId)) throw new Error('Invalid outfit ID.')
  const library = readLibrary(playerUuid)
  const index = library.outfits.findIndex((outfit) => outfit.id === outfitId)
  if (index < 0) throw new Error('The saved outfit no longer exists.')
  const appearance = parseAppearance(appearanceValue)
  if (appearance.skinId && !library.skins.some((skin) => skin.id === appearance.skinId)) {
    throw new Error('The selected skin is not in your saved skins.')
  }
  const outfit: SavedOutfit = {
    ...library.outfits[index],
    ...appearance,
    updatedAt: Date.now()
  }
  library.outfits[index] = outfit
  writeLibrary(playerUuid, library)
  return outfit
}

export function renameOutfit(playerUuid: string, outfitId: string, nameValue: unknown): SavedOutfit {
  if (!ID.test(outfitId)) throw new Error('Invalid outfit ID.')
  const library = readLibrary(playerUuid)
  const index = library.outfits.findIndex((outfit) => outfit.id === outfitId)
  if (index < 0) throw new Error('The saved outfit no longer exists.')
  const outfit = { ...library.outfits[index], name: normalizedName(nameValue, 48) }
  library.outfits[index] = outfit
  writeLibrary(playerUuid, library)
  return outfit
}

export function getSavedOutfit(playerUuid: string, outfitId: string): SavedOutfit | null {
  if (!ID.test(outfitId)) throw new Error('Invalid outfit ID.')
  return readLibrary(playerUuid).outfits.find((outfit) => outfit.id === outfitId) ?? null
}

export function removeSavedOutfit(playerUuid: string, outfitId: string): void {
  if (!ID.test(outfitId)) throw new Error('Invalid outfit ID.')
  const library = readLibrary(playerUuid)
  const outfits = library.outfits.filter((outfit) => outfit.id !== outfitId)
  if (outfits.length === library.outfits.length) throw new Error('The saved outfit no longer exists.')
  library.outfits = outfits
  writeLibrary(playerUuid, library)
}
