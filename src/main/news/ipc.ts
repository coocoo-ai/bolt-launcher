import { ipcMain } from 'electron'
import {
  connectNewsPublisher,
  disconnectNewsPublisher,
  fetchNews,
  getNewsPublisher,
  publishNews
} from '../news'

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function registerNewsIpc(): void {
  ipcMain.handle('news:get', async () => {
    try {
      return { ok: true, feed: await fetchNews() }
    } catch (error) {
      return { ok: false, error: errorMessage(error, 'Could not load news.') }
    }
  })

  ipcMain.handle('news:publisher', async () => {
    try {
      return { ok: true, ...(await getNewsPublisher()) }
    } catch (error) {
      return { ok: false, error: errorMessage(error, 'Could not check the connected GitHub account.') }
    }
  })

  ipcMain.handle('news:connect', async (_event, token) => {
    try {
      return { ok: true, ...(await connectNewsPublisher(token)) }
    } catch (error) {
      return { ok: false, error: errorMessage(error, 'Could not connect the GitHub account.') }
    }
  })

  ipcMain.handle('news:disconnect', () => {
    try {
      disconnectNewsPublisher()
      return { ok: true }
    } catch (error) {
      return { ok: false, error: errorMessage(error, 'Could not disconnect the GitHub account.') }
    }
  })

  ipcMain.handle('news:publish', async (_event, post) => {
    try {
      return { ok: true, post: await publishNews(post) }
    } catch (error) {
      return { ok: false, error: errorMessage(error, 'Could not publish the news post.') }
    }
  })
}
