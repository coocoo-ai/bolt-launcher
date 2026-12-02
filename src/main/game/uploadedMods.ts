import { randomBytes } from 'crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { basename, extname, join } from 'path'
import { app } from 'electron'

const UPLOADED_MOD_ID = /^[a-f0-9]{32}$/
const MANAGED_MOD_FILE = /^bolt-upload-[a-f0-9]{32}\.jar$/
const MAX_FILE_SIZE = 100 * 1024 * 1024
const MAX_UPLOAD_SIZE = 500 * 1024 * 1024
const MAX_FILES_PER_UPLOAD = 20

function uploadedModRoot(): string {
  return join(app.getPath('userData'), 'uploaded-mods')
}

function storedModPath(id: string): string {
  if (!UPLOADED_MOD_ID.test(id)) throw new Error('Invalid uploaded mod.')
  return join(uploadedModRoot(), `${id}.jar`)
}

function displayName(filePath: string): string {
  const name = basename(filePath, extname(filePath)).replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80)
  return name || 'Uploaded mod'
}

export interface UploadedModEntry {
  name: string
  why: string
  localFile: string
}

export function saveUploadedMods(filePaths: string[]): UploadedModEntry[] {
  if (filePaths.length > MAX_FILES_PER_UPLOAD) {
    throw new Error(`Choose no more than ${MAX_FILES_PER_UPLOAD} mod files at a time.`)
  }

  const root = uploadedModRoot()
  mkdirSync(root, { recursive: true })
  const created: string[] = []
  let totalSize = 0
  try {
    return filePaths.map((filePath) => {
      if (extname(filePath).toLowerCase() !== '.jar') {
        throw new Error(`${basename(filePath)} is not a .jar file.`)
      }
      const info = statSync(filePath)
      if (!info.isFile() || info.size === 0 || info.size > MAX_FILE_SIZE) {
        throw new Error(`${basename(filePath)} must be a non-empty file under 100 MB.`)
      }
      totalSize += info.size
      if (totalSize > MAX_UPLOAD_SIZE) throw new Error('The selected files exceed the 500 MB upload limit.')

      const id = randomBytes(16).toString('hex')
      copyFileSync(filePath, storedModPath(id))
      created.push(id)
      return { name: displayName(filePath), why: 'Uploaded file', localFile: id }
    })
  } catch (error) {
    for (const id of created) rmSync(storedModPath(id), { force: true })
    throw error
  }
}

export function syncUploadedMods(
  instancePath: string,
  uploaded: Array<{ localFile: string; enabled: boolean }>
): void {
  if (uploaded.length > 100 || uploaded.some((mod) => !UPLOADED_MOD_ID.test(mod.localFile))) {
    throw new Error('Invalid uploaded mod list.')
  }

  const modsDir = join(instancePath, 'mods')
  const manifestPath = join(instancePath, '.bolt-uploaded-mods.json')
  mkdirSync(modsDir, { recursive: true })

  let previousIds: string[] = []
  if (existsSync(manifestPath)) {
    const saved: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
    if (
      typeof saved === 'object' &&
      saved !== null &&
      Array.isArray((saved as Record<string, unknown>).ids)
    ) {
      previousIds = (saved as { ids: unknown[] }).ids.filter(
        (id): id is string => typeof id === 'string' && UPLOADED_MOD_ID.test(id)
      )
    }
  }

  const unique = new Map(uploaded.map((mod) => [mod.localFile, mod.enabled]))
  const enabledIds = new Set([...unique].filter(([, enabled]) => enabled).map(([id]) => id))
  const currentIds = new Set(unique.keys())

  for (const id of previousIds) {
    if (!currentIds.has(id) || !enabledIds.has(id)) {
      const target = join(modsDir, `bolt-upload-${id}.jar`)
      if (MANAGED_MOD_FILE.test(basename(target))) rmSync(target, { force: true })
    }
  }

  for (const id of enabledIds) {
    const source = storedModPath(id)
    if (!existsSync(source)) throw new Error(`Uploaded mod file ${id} is missing. Remove and upload it again.`)
    const target = join(modsDir, `bolt-upload-${id}.jar`)
    copyFileSync(source, target)
  }

  writeFileSync(manifestPath, JSON.stringify({ ids: [...currentIds] }, null, 2))
}
