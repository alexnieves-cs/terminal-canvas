import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BrowserWindow, type WebContents } from 'electron'

/**
 * M1292. THE PRACTICE ROOM, a window of its own. It is the app's own window
 * drawn over a played bridge (src/renderer/practice.html, src/web/try), with
 * scripted agents, for somebody who has no agent yet and wants to see one work.
 *
 * It can reach nothing real, and that is by what it is not given: no preload,
 * so there is no way to main; a session kept in memory only, so it cannot read
 * or change what the app's window stored; and no menu keys, because the menu
 * acts on the app's window, and ⌘N pressed here would open a terminal there.
 * On a Mac the menu bar is everybody's, so a row clicked there still acts on the app.
 */
let open: BrowserWindow | null = null
const ours = new WeakSet<WebContents>()
export const isPracticeRoom = (contents: WebContents): boolean => ours.has(contents)

export function openPracticeRoom(app: BrowserWindow | null): void {
  if (open !== null && !open.isDestroyed()) {
    if (open.isMinimized()) open.restore()
    open.show()
    open.focus()
    return
  }
  const win = new BrowserWindow({
    width: 1200, height: 800, show: false, backgroundColor: '#12131a', title: 'Practice room',
    webPreferences: { partition: 'tc-practice', contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false }
  })
  open = win
  const contents = win.webContents
  ours.add(contents)
  // Nothing in it is worth bringing back: the card opens another.
  contents.on('render-process-gone', () => { if (!win.isDestroyed()) win.destroy() })
  shutIn(contents)
  if (process.platform !== 'darwin') win.removeMenu()
  contents.setIgnoreMenuShortcuts(true)
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key.toLowerCase() !== 'w' || !(process.platform === 'darwin' ? input.meta : input.control) || input.shift || input.alt) return
    event.preventDefault()
    win.close()
  })
  win.on('page-title-updated', (event) => event.preventDefault())
  win.once('ready-to-show', () => win.show())
  // It is about the app's window, and on its own it would keep a closed app running on Linux.
  const shut = (): void => { if (!win.isDestroyed()) win.close() }
  app?.once('closed', shut)
  win.on('closed', () => { if (app !== null && !app.isDestroyed()) app.removeListener('closed', shut); if (open === win) open = null })
  const dev = process.env['ELECTRON_RENDERER_URL']
  void (dev ? win.loadURL(`${dev}/practice.html`) : win.loadFile(join(__dirname, '../renderer/practice.html')))
}

/** No page but its own, no window from it, and nothing it may ask this computer for. */
function shutIn(contents: WebContents): void {
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.session.setPermissionRequestHandler((_contents, _permission, answer) => answer(false))
  contents.session.setPermissionCheckHandler(() => false)
  // Its page says 'self', and to a page read from disk every file is that. So: the app's own page files and nothing else.
  // By path and not by address: two spellings of one folder (a `[` in it) are the same place.
  const dev = process.env['ELECTRON_RENDERER_URL'], pages = join(__dirname, '../renderer') + sep
  const own = (url: string): boolean => { try { return dev === undefined ? fileURLToPath(url).startsWith(pages) : url.startsWith(`${dev}/`) } catch { return false } }
  // A call between two pages goes round the filter below.
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  contents.session.webRequest.onBeforeRequest((request, answer) => {
    const local = /^(?:data|blob|devtools):/.test(request.url) || (dev !== undefined && request.url.startsWith('ws://localhost'))
    answer({ cancel: !local && !own(request.url) })
  })
}
