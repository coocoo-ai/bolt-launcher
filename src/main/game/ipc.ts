import { app, BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron'
import { mkdirSync } from 'fs'
import { join } from 'path'
import { AuthError } from '../auth/microsoft'
import { loadProfiles, saveProfiles } from '../profiles'
import { instanceDir } from '../paths'
import { getModDetails, getModIcons, searchMods } from '../search'
import { installedVersionNumbers, installMods, latestVersionNumbers } from './mods'
import { getSettings, updateSettings } from '../settings'
import { play } from './play'
import { importMrpack, savePackModIndex, scanPackMods } from './mrpack'
import { saveUploadedMods } from './uploadedMods'

const mrpackImports = new Map<string, AbortController>()

function validateModUpload(profileId: unknown): { remaining: number } | { error: string } {
  if (typeof profileId !== 'string' || !/^custom-[a-zA-Z0-9._-]{1,120}$/.test(profileId)) {
    return { error: 'Invalid profile.' }
  }

  const profile = loadProfiles().find((item) => item.id === profileId)
  if (!profile || profile.loader !== 'Fabric') {
    return { error: 'Local mod files can only be added to a Fabric profile.' }
  }

  const remaining = 100 - profile.mods.length
  if (remaining <= 0) return { error: 'This profile already has the maximum of 100 mods.' }
  return { remaining }
}

function saveModFiles(profileId: unknown, filePaths: string[]) {
  const validation = validateModUpload(profileId)
  if ('error' in validation) return { ok: false, error: validation.error }
  if (filePaths.length > validation.remaining) {
    return {
      ok: false,
      error: `You can add ${validation.remaining} more mod${validation.remaining === 1 ? '' : 's'} to this profile.`
    }
  }

  try {
    return { ok: true, mods: saveUploadedMods(filePaths) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not add the selected mod files.' }
  }
}

function validModRequest(req: any): boolean {
  return (
    typeof req?.profileId === 'string' &&
    /^[a-zA-Z0-9._-]{1,120}$/.test(req.profileId) &&
    Array.isArray(req.projects) &&
    req.projects.length <= 100 &&
    req.projects.every((p: unknown) => typeof p === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(p)) &&
    (req.includeSupportMods === undefined || typeof req.includeSupportMods === 'boolean') &&
    (req.includeModMenu === undefined || typeof req.includeModMenu === 'boolean') &&
    (req.modVersions === undefined ||
      (typeof req.modVersions === 'object' &&
        req.modVersions !== null &&
        !Array.isArray(req.modVersions) &&
        Object.entries(req.modVersions).every(
          ([project, versionId]) =>
            req.projects.includes(project) &&
            /^[a-zA-Z0-9_-]{2,64}$/.test(project) &&
            typeof versionId === 'string' &&
            /^[a-zA-Z0-9_-]{2,64}$/.test(versionId)
        ))) &&
    typeof req.mcVersion === 'string' &&
    /^[a-zA-Z0-9._-]+$/.test(req.mcVersion)
  )
}

export function registerGameIpc(): void {
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:set', (_event, patch) => updateSettings(patch))

  ipcMain.handle('profiles:get', async () => {
    const profiles = loadProfiles()
    let enriched = false
    const result = await Promise.all(profiles.map(async (profile) => {
      if (!profile.modpack || profile.modpack.mods?.every((mod) => typeof mod.path === 'string')) return profile
      const instance = instanceDir(profile.id)
      const mods = await scanPackMods(instance)
      savePackModIndex(instance, mods)
      enriched = true
      return {
        ...profile,
        modpack: {
          ...profile.modpack,
          modCount: mods.length || profile.modpack.modCount,
          mods
        }
      }
    }))
    if (enriched) saveProfiles(result)
    return result
  })
  ipcMain.handle('profiles:set', (_event, profiles) => saveProfiles(profiles))
  ipcMain.handle('profiles:open-folder', async (_event, profileId) => {
    if (typeof profileId !== 'string' || !/^[a-zA-Z0-9._-]{1,120}$/.test(profileId)) {
      return { ok: false, error: 'Invalid profile.' }
    }
    if (!loadProfiles().some((profile) => profile.id === profileId)) {
      return { ok: false, error: 'Profile not found.' }
    }

    try {
      const folder = instanceDir(profileId)
      mkdirSync(folder, { recursive: true })
      mkdirSync(join(folder, 'mods'), { recursive: true })
      mkdirSync(join(folder, 'resourcepacks'), { recursive: true })
      const error = await shell.openPath(folder)
      return error ? { ok: false, error } : { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not open the profile folder.' }
    }
  })
  ipcMain.handle('profiles:import-mrpack', async (event, req) => {
    if (
      typeof req?.profileId !== 'string' ||
      !/^custom-[a-zA-Z0-9._-]{1,120}$/.test(req.profileId) ||
      typeof req?.importId !== 'string' ||
      !/^[a-zA-Z0-9._-]{1,120}$/.test(req.importId) ||
      (req?.includeBoltClientMod !== undefined && typeof req.includeBoltClientMod !== 'boolean') ||
      mrpackImports.has(req.importId)
    ) {
      return { ok: false, cancelled: false, error: 'Invalid modpack import request.' }
    }

    const controller = new AbortController()
    mrpackImports.set(req.importId, controller)
    try {
      const parent = BrowserWindow.fromWebContents(event.sender)
      const options: OpenDialogOptions = {
        title: 'Import Fabric modpack',
        buttonLabel: 'Import',
        filters: [{ name: 'Modrinth modpack', extensions: ['mrpack'] }],
        properties: ['openFile']
      }
      const selection = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options)
      if (selection.canceled) return { ok: false, cancelled: true }
      if (controller.signal.aborted) return { ok: false, cancelled: true }
      if (!selection.filePaths[0]) return { ok: false, cancelled: false, error: 'No modpack file was selected.' }

      const imported = await importMrpack(
        selection.filePaths[0],
        req.profileId,
        controller.signal,
        req.includeBoltClientMod === true
      )
      return { ok: true, ...imported }
    } catch (error) {
      return controller.signal.aborted
        ? { ok: false, cancelled: true }
        : { ok: false, cancelled: false, error: error instanceof Error ? error.message : 'Could not import the modpack.' }
    } finally {
      mrpackImports.delete(req.importId)
    }
  })
  ipcMain.handle('profiles:cancel-mrpack-import', (_event, importId) => {
    if (typeof importId === 'string') mrpackImports.get(importId)?.abort()
  })

  ipcMain.handle('mods:upload-files', async (event, profileId) => {
    const validation = validateModUpload(profileId)
    if ('error' in validation) return { ok: false, error: validation.error }

    const parent = BrowserWindow.fromWebContents(event.sender)
    const options: OpenDialogOptions = {
      title: 'Upload Fabric mod files',
      buttonLabel: 'Add mods',
      filters: [{ name: 'Minecraft mod files', extensions: ['jar'] }],
      properties: ['openFile', 'multiSelections']
    }

    try {
      const selection = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options)
      if (selection.canceled) return { ok: true, mods: [] }
      return saveModFiles(profileId, selection.filePaths)
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not add the selected mod files.' }
    }
  })

  ipcMain.handle('mods:upload-dropped-files', (_event, profileId, filePaths) => {
    if (
      !Array.isArray(filePaths) ||
      filePaths.some((filePath) => typeof filePath !== 'string' || filePath.length === 0)
    ) {
      return { ok: false, error: 'Could not access the dropped mod files.' }
    }
    return saveModFiles(profileId, filePaths)
  })

  ipcMain.handle('mods:search', async (_event, req) => {
    try {
      return { ok: true, ...(await searchMods(req)) }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Search failed.' }
    }
  })

  ipcMain.handle('mods:icons', async (_event, req) => {
    if (
      !Array.isArray(req?.projects) ||
      req.projects.length > 100 ||
      !req.projects.every((project: unknown) => typeof project === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(project))
    ) {
      return { ok: false, error: 'Invalid mod icon request.' }
    }
    try {
      return { ok: true, icons: await getModIcons(req.projects) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not load mod icons.' }
    }
  })

  ipcMain.handle('mods:details', async (_event, req) => {
    if (
      typeof req?.projectId !== 'string' ||
      !/^[a-zA-Z0-9_-]{2,64}$/.test(req.projectId) ||
      typeof req.mcVersion !== 'string' ||
      !/^[a-zA-Z0-9._-]+$/.test(req.mcVersion)
    ) {
      return { ok: false, error: 'Invalid request.' }
    }
    try {
      return { ok: true, ...(await getModDetails(req.projectId, req.mcVersion)) }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Could not load mod details.' }
    }
  })

  ipcMain.handle('mods:versions', async (_event, req) => {
    if (!validModRequest(req)) return { ok: false, error: 'Invalid request.' }
    try {
      return {
        ok: true,
        versions: await latestVersionNumbers(req.projects, req.mcVersion),
        installed: installedVersionNumbers(instanceDir(req.profileId), req.projects, req.mcVersion)
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Could not read installed mod versions.' }
    }
  })

  ipcMain.handle('mods:update', async (_event, req) => {
    if (!validModRequest(req)) return { ok: false, error: 'Invalid request.' }
    try {
      const result = await installMods(
        instanceDir(req.profileId),
        req.mcVersion,
        req.projects,
        () => {},
        req.modVersions,
        req.includeSupportMods !== false,
        req.includeModMenu !== false
      )
      if (result.usedOffline) return { ok: false, error: 'Could not connect to Modrinth to update mods.' }
      return { ok: true, versions: result.versions, versionIds: result.versionIds, skipped: result.skipped }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Could not update mods.' }
    }
  })

  ipcMain.handle('game:play', async (event, req) => {
    const send = (channel: string, payload: unknown) => {
      if (!event.sender.isDestroyed()) event.sender.send(channel, payload)
    }
    try {
      const closeOnLaunch = getSettings().closeOnLaunch
      await play(
        req,
        (progress) => send('game:progress', progress),
        (code, error) => {
          send('game:exited', { code, error })
          if (closeOnLaunch || BrowserWindow.getAllWindows().length === 0) app.quit()
        }
      )
      // Keep the main process alive until Minecraft exits so synced settings can be saved.
      if (closeOnLaunch) {
        for (const window of BrowserWindow.getAllWindows()) window.hide()
      }
      return { ok: true }
    } catch (e) {
      const error = e instanceof Error ? e : new Error(String(e))
      if (BrowserWindow.getAllWindows().length === 0) app.quit()
      return {
        ok: false,
        error: error.message,
        needsSignIn: error instanceof AuthError && error.code === 'expired'
      }
    }
  })
}
