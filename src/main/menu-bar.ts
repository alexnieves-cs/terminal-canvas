import { Menu, Tray, app, globalShortcut, nativeImage, type BrowserWindow, type Rectangle } from 'electron'
import { IPC_EVENTS } from '../shared/ipc-contract'
import { needsYouCount } from '../shared/attention-words'
import { oneZoomOpen, windowCommand, type OneSettings } from './bootstrap/one-window'
import { menuBarMark } from './voice-mark'

/**
 * The UX pass (notes/ux-proposals.md 5.1). THE APP OUTSIDE ITS WINDOW.
 *
 * Two doors that work while another app is in front:
 *  - a menu-bar item whose title is the needs-you count (the dock badge's
 *    number, from the same one writer), with New task… and Show in its menu;
 *  - a system-wide chord, ⌃⌥Space, that brings the window forward on the
 *    New task sheet.
 *
 * Neither reads or sends anything the window does not already: the count is
 * the badge's, and both verbs are the menu's own `SPAWN_OPEN_SHEET 'task'`
 * and focus. A chord another app already holds is left to it — `register`
 * returns false and the menu-bar row still opens the sheet.
 *
 * M1260. With the One zoom window on, the item and the chord open the lead's own
 * panel instead (`voice-panel.ts`), the menu is on the other mouse button, and
 * the item has a mark: a count of nothing leaves nothing to click. Off, all of
 * this is what 7.0 has. The switch is read when it is used.
 *
 * Module state, not a store: one tray per process, made after `whenReady`
 * (a Tray before it throws), and `menuBarCount` may be called earlier by the
 * badge — the count is held and painted when the tray exists.
 */

export const NEW_TASK_GLOBAL_CHORD = 'Control+Alt+Space'

let tray: Tray | null = null
let count = 0
let windowOf: () => BrowserWindow | null = () => null
let settings: OneSettings = { getSetting: () => undefined }
let closedAtWork: () => boolean = () => false
let togglePanel: ((from: 'click' | 'keys') => void) | null = null
/** With the canvas in front it is the canvas's menu, until its window is closed with rooms at work: then nothing else of the app is on the screen. */
const usesPanel = (): boolean => togglePanel !== null && (oneZoomOpen(settings) || closedAtWork())

/** The menu-bar title for a count: the number alone, or nothing at zero (never a bare "0"). */
export function menuBarTitle(n: number): string {
  return n > 0 ? String(n) : ''
}

function bringForward(): BrowserWindow | null {
  const win = windowOf()
  if (win === null || win.isDestroyed()) return null
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  return win
}

/** Where the item is, for what opens under it. Null when there is none, or it is hidden for want of room. */
export function menuBarPlace(): Rectangle | null {
  const at = tray?.getBounds()
  return at === undefined || at.width === 0 ? null : at
}

const pressed = (): void => { if (usesPanel()) togglePanel?.('keys'); else newTask() }

function newTask(): void {
  bringForward()?.webContents.send(...windowCommand(settings, { kind: 'new-task' }, IPC_EVENTS.SPAWN_OPEN_SHEET, 'task'))
}

/** Also after a setting changed: which of the two this is, is one. */
export function paintMenuBar(): void {
  if (tray === null) return
  const panel = usesPanel()
  tray.setImage(panel ? menuBarMark() : nativeImage.createEmpty())
  tray.setTitle(menuBarTitle(count))
  tray.setToolTip(count > 0 ? `Terminal Canvas · ${needsYouCount(count)}` : 'Terminal Canvas')
  const menu = Menu.buildFromTemplate([
    {
      label: count > 0 ? `${needsYouCount(count)}: show the next` : 'Nothing needs you',
      enabled: count > 0,
      // The ⌘J path with no id: the renderer walks to the first that waits.
      click: () => { bringForward()?.webContents.send(...windowCommand(settings, { kind: 'show' }, IPC_EVENTS.ATTENTION_JUMP, null)) }
    },
    { type: 'separator' },
    panel ? { label: 'Ask the lead…', accelerator: NEW_TASK_GLOBAL_CHORD, click: pressed } : { label: 'New task…', accelerator: NEW_TASK_GLOBAL_CHORD, click: newTask },
    { label: 'Show Terminal Canvas', click: () => { bringForward() } },
    { type: 'separator' },
    { role: 'quit' }
  ])
  held = menu
  // An item that has a menu opens it on every click, so with the panel it has none.
  tray.setContextMenu(panel ? null : menu)
}
/** Kept: a menu nobody holds is collected while it is open. */
let held: Menu | null = null

/** The badge's sink calls this with the same sum it writes on the dock. */
export function menuBarCount(n: number): void {
  count = n
  paintMenuBar()
}

export function installMenuBar(getWindow: () => BrowserWindow | null, from: OneSettings, panel?: (from: 'click' | 'keys') => void, atWork: () => boolean = () => false): void {
  closedAtWork = atWork
  togglePanel = panel ?? null
  windowOf = getWindow
  settings = from
  if (tray === null) {
    tray = new Tray(nativeImage.createEmpty())
    tray.on('click', () => { if (usesPanel()) togglePanel?.('click') })
    tray.on('right-click', () => { if (usesPanel() && held !== null) tray?.popUpContextMenu(held) })
    paintMenuBar()
  }
  if (!globalShortcut.isRegistered(NEW_TASK_GLOBAL_CHORD)) {
    const ok = globalShortcut.register(NEW_TASK_GLOBAL_CHORD, pressed)
    if (!ok) console.warn(`[menu-bar] ${NEW_TASK_GLOBAL_CHORD} is held by another app; the menu-bar item still does it`)
  }
  app.on('will-quit', () => { globalShortcut.unregister(NEW_TASK_GLOBAL_CHORD) })
}
