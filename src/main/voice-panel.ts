import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, screen, type IpcMainEvent, type IpcMainInvokeEvent, type Rectangle, type WebContents } from 'electron'
import { IPC, IPC_EVENTS } from '../shared/ipc-contract'
import { parseQuickAsk, QUICK_ACTS, type QuickAnswer, type QuickAsk, type QuickNews, type QuickPanelState, type QuickToWindow } from '../shared/voice'
import { PANEL } from '../shared/voice-channels'
import { VOICE_ACTS, type ListenAnswer } from '../shared/voice-speech'
import { oneZoomOpen, type OneSettings } from './bootstrap/one-window'
import { requestFromRendererWith } from './ipc'
import type { Decide } from './decide'
import { installVoiceEar } from './voice-ear'
import { besideTheApp, hidesInstead, panelBox, PANEL_WIDTH } from './voice-place'

/**
 * M1260. THE LEAD, FROM ANYWHERE ON THE MAC: a small window under the menu bar.
 *
 * It holds nothing. The rooms, the lead and Accept run in the app's own window,
 * so an ask goes main → that window → back, and that window has to be there: it
 * is made without being shown when there is none, and with work going on closing
 * it hides it (`mind`).
 *
 * The panel does not bring the app forward. On a Mac it is an NSPanel that takes
 * the keyboard without making this the front app, so when it goes the keyboard is
 * back where it was. Never `app.focus()` or `show()` on it.
 */
export interface VoicePanelDeps {
  window: () => BrowserWindow | null
  /** Make the app's window without showing it. */
  openHidden: () => void
  settings: OneSettings
  /** M1261. The one way to answer from outside the window. */
  decide: Decide
  /** Where the menu bar item is, or null when it is nowhere on screen. */
  tray: () => Rectangle | null
  /** Holds one fact: that the person has been told a closed window goes on working. */
  file: string
  /** What the menu bar item is may have changed. */
  repaint: () => void
}
export interface VoicePanel {
  /** The menu bar item or the keys: open it, or put it away. */
  toggle(from: 'click' | 'keys'): void
  /** M1408. The app's window was closed and the rooms in it go on: this is where they can be reached, also with the canvas in front. */
  closedAtWork(): boolean
  /** Called for every window the app makes. */
  mind(window: BrowserWindow): void
  /** Quit was asked for: from now on closing is closing. */
  quitting(): void
}

/** How long a starting app is waited for, and then an answer from it. */
const READY_MS = 30_000
const ANSWER_MS = 20_000
/** A question the record does not answer by itself goes to a planner, which has a minute of its own. */
const SAY_MS = 90_000
/** "Your rooms go on" is on the screen without having been asked for, so it goes by itself. */
const STAYED_MS = 9000
/** A press on the menu bar item takes the keyboard from the panel first, which puts it away. The click that follows is that same press. */
const SAME_PRESS_MS = 400

export function installVoicePanel(deps: VoicePanelDeps): VoicePanel {
  let panel: BrowserWindow | null = null
  let height = 0
  let blurred = 0
  let keyed = false
  let news: QuickNews | null = null
  let watching = false
  let hidden = false
  /** The last that was heard, kept while the page loads again: closing it in that second must not stop the rooms. */
  let going = false
  /** The rooms have not come for as long as an ask would wait. */
  let late = false
  let lateTimer: ReturnType<typeof setTimeout> | null = null
  let quitting = false
  /** Closed with work going on, and not opened again since. */
  let closed = false
  let stayed = false
  let stayedTimer: ReturnType<typeof setTimeout> | null = null
  const waiters = new Set<() => void>()
  const asking = new Map<string, Promise<QuickAnswer>>()
  /** Answers that are waited for from the app's page. */
  const waited = new Set<() => void>()
  const door = deps.decide.for('the menu bar', QUICK_ACTS)

  const appWindow = (): BrowserWindow | null => { const w = deps.window(); return w === null || w.isDestroyed() ? null : w }
  /** macOS is asking whether the microphone may be used, which takes the keyboard. */
  let asked = false
  const ear = installVoiceEar({
    window: () => appWindow(), changed: () => tell(),
    heard: (h) => { if (panel !== null && !panel.isDestroyed()) panel.webContents.send(PANEL.HEARD, h) }
  })
  const open = (): boolean => panel !== null && !panel.isDestroyed() && panel.isVisible()
  const read = (): boolean => news?.view != null && news.view.rooms !== null
  const state = (): QuickPanelState => ({ app: read() ? 'here' : late ? 'stuck' : 'opening', view: news?.view ?? null, stayed, voice: { model: ear.model.state(), aloud: deps.settings.getSetting('voice.aloud') === true } })
  const tell = (): void => { if (panel !== null && !panel.isDestroyed()) panel.webContents.send(PANEL.STATE, state()) }

  const toWindow = (wc: WebContents, ask: QuickToWindow, ms = ANSWER_MS): Promise<QuickAnswer> => requestFromRendererWith<QuickAnswer, QuickToWindow>(wc, IPC_EVENTS.QUICK_ASK, ask,
    { ok: false, reason: 'The app has not answered yet. Open it to see whether that went through before you ask again' }, ms)
  /** The rooms are worked out for the panel only while somebody looks at it, or waits for an answer. */
  function watch(again = false): void {
    const on = open() || asking.size > 0
    if (on === watching && !again) return
    watching = on
    const win = appWindow()
    // Before its first news nobody there is listening: `heard` asks again.
    if (win !== null && news !== null) void toWindow(win.webContents, { kind: 'watch', on })
  }

  function heard(next: QuickNews | null): void {
    const first = news === null && next !== null
    news = next
    if (next !== null && next.going !== null) going = next.going
    if (first && watching) watch(true)
    if (first) tellUnseen()
    if (read()) for (const fn of [...waiters]) fn()
    if (next === null) for (const fn of [...waited]) fn()
    lateness()
    tell()
  }

  function lateness(): void {
    if (read() || !open()) late = false
    if (read() || !open()) { if (lateTimer !== null) clearTimeout(lateTimer); lateTimer = null } else if (!late && lateTimer === null) lateTimer = setTimeout(() => { lateTimer = null; late = true; tell() }, READY_MS)
  }

  /* ── The app's window ──────────────────────────────────────────────────── */

  /* A window nobody sees goes on working. Chromium's own way with one is wrong here twice: after five minutes its
     timers come once a minute, and a page caught drawing while it is hidden waits for that drawing to finish, which
     is when the window is shown again. That stopped every room, in ten of nineteen tries. So Chromium is not told
     (`setBackgroundThrottling`), and the page is, by `away`, and stops drawing by itself. */
  function unseen(window: BrowserWindow, on: boolean): void {
    if (window.isDestroyed()) return
    window.webContents.setBackgroundThrottling(!on)
    if (window === appWindow()) { hidden = on; tellUnseen() }
  }
  function tellUnseen(): void {
    const win = appWindow()
    if (win !== null && news !== null) void toWindow(win.webContents, { kind: 'away', on: hidden })
  }
  function openHidden(): void {
    late = false
    heard(null)
    deps.openHidden()
    const win = appWindow()
    if (win !== null) unseen(win, true)
  }

  async function ready(): Promise<BrowserWindow | null> {
    if (appWindow() === null) openHidden()
    watch()
    if (!read()) {
      await new Promise<void>((done) => {
        const over = (): void => { clearTimeout(timer); waiters.delete(over); done() }
        const timer = setTimeout(over, READY_MS)
        waiters.add(over)
      })
    }
    return read() ? appWindow() : null
  }

  function forward(): void {
    const win = appWindow()
    if (win === null) return
    hide()
    if (win.isMinimized()) win.restore()
    // The crash guard gives up after a few. A person who opens it wants one more try.
    if (win.webContents.isCrashed()) win.webContents.reload()
    win.show()
    app.focus({ steal: true })
    win.focus()
  }

  /** A page that is gone or loads again answers nobody, and an accept would be waited for for minutes. */
  async function orGone(answer: Promise<QuickAnswer>, asked: QuickAsk): Promise<QuickAnswer> {
    const harmless = asked.kind === 'look' || asked.kind === 'go' || (asked.kind === 'say' && asked.question === true)
    let over = (): void => undefined
    const gone = new Promise<QuickAnswer>((done) => { over = () => done({ ok: false, reason: `The app started again before it answered. ${harmless ? 'Try again' : 'It may have gone through, so look there before you try again'}` }) })
    waited.add(over)
    try { return await Promise.race([answer, gone]) } finally { waited.delete(over) }
  }
  async function carry(ask: QuickAsk): Promise<QuickAnswer> {
    // Its rooms do not come, so it is opened as it is, for the person to see.
    if (late && ask.kind === 'go') { if (appWindow() === null) openHidden(); forward(); return { ok: true, said: '' } }
    const win = await ready()
    if (win === null) return { ok: false, reason: 'The app has not opened its rooms. Open Terminal Canvas and look there' }
    const answer = await orGone(pass(win, ask), ask)
    if (answer.ok && (ask.kind === 'go' || ask.kind === 'hand' || answer.open === true)) forward()
    return answer
  }
  async function pass(win: BrowserWindow, ask: QuickAsk): Promise<QuickAnswer> {
    if (ask.kind === 'look') { const r = await door.show(ask.id); return r.ok ? { ok: true, said: '', look: { short: r.short, key: r.key } } : { ok: false, reason: r.reason } }
    if (ask.kind === 'decide') { const r = await door.answer(ask.key, ask.act, ask.words); return r.ok ? { ok: true, said: r.said } : { ok: false, reason: r.reason } }
    return toWindow(win.webContents, ask, ask.kind === 'say' ? SAY_MS : ANSWER_MS)
  }
  /** The same ask again before the first is answered is one ask: two presses must not make two rooms. */
  function ask(what: QuickAsk): Promise<QuickAnswer> {
    const key = JSON.stringify(what), had = asking.get(key)
    if (had !== undefined) return had
    // Kept before it starts: with the panel gone, it is what makes the window work out what it is about.
    const mine = Promise.resolve().then(() => carry(what)).finally(() => { asking.delete(key); watch() })
    asking.set(key, mine)
    return mine
  }

  function mind(window: BrowserWindow): void {
    const wc = window.webContents
    const forget = (): void => { if (appWindow() === window || appWindow() === null) heard(null) }
    // Once it has happened: a dropped file or a link starts one too, and the app stops those.
    wc.on('did-navigate', forget)
    wc.on('render-process-gone', forget)
    window.on('close', (event) => {
      // A dead page is doing nothing, and closing it is how a person gets a new one.
      if (wc.isCrashed()) return
      if (!hidesInstead({ going, quitting })) return
      event.preventDefault()
      // Hidden while full screen, a window leaves its black space behind it.
      if (window.isFullScreen()) { window.once('leave-full-screen', () => { if (!window.isDestroyed()) away(window) }); window.setFullScreen(false) } else away(window)
    })
    window.on('closed', () => {
      forget()
      if (appWindow() === null) { going = false; setClosed(false) }
      // Elsewhere the app ends with its last window, and a hidden panel is one.
      if (process.platform !== 'darwin' && panel !== null && !panel.isDestroyed()) panel.destroy()
    })
    // It is back, so there is nothing to say about where it went. macOS says so up to 50 ms late, so by then it can be
    // hidden again: taken at its word, that put the note away and handed the page back to Chromium to slow down.
    const back = (): void => { if (!window.isVisible()) return; setClosed(false); unseen(window, false); if (stayed) { unsay(); hide() } }
    window.on('show', back)
    window.on('focus', back)
    window.on('restore', back)
    // By ⌘H and by the yellow button too. On a Mac also when another window covers all of it, and then it is still `isVisible`.
    const gone = (): void => { if (going || oneZoomOpen(deps.settings)) unseen(window, true) }
    window.on('hide', gone)
    window.on('minimize', () => { if (window.isMinimized()) gone() })
  }
  function setClosed(on: boolean): void { if (on === closed) return; closed = on; deps.repaint() }
  function away(window: BrowserWindow): void {
    setClosed(true)
    unseen(window, true)
    window.hide()
    if (toldBefore()) return
    try { writeFileSync(deps.file, JSON.stringify({ stayed: true })) } catch (error) { console.warn('[voice] could not keep that the closed window was explained', error) }
    stayed = true
    show(false)
    stayedTimer = setTimeout(() => { if (panel !== null && !panel.isDestroyed() && !panel.isFocused()) hide() }, STAYED_MS)
  }
  function toldBefore(): boolean {
    try { return (JSON.parse(readFileSync(deps.file, 'utf8')) as { stayed?: unknown }).stayed === true } catch { return false }
  }
  function unsay(): void {
    stayed = false
    if (stayedTimer !== null) clearTimeout(stayedTimer)
    stayedTimer = null
  }

  /* ── The panel ─────────────────────────────────────────────────────────── */

  function place(): void {
    if (panel === null || panel.isDestroyed()) return
    const tray = deps.tray()
    // The keys work from any screen, so without a menu bar item it opens on the one the pointer is on.
    const on = tray === null ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) : screen.getDisplayMatching(tray)
    panel.setBounds(panelBox(height, on.workArea, tray))
    // A see-through window keeps the shadow of its last shape.
    if (process.platform === 'darwin') panel.invalidateShadow()
  }

  function make(): BrowserWindow {
    const made = new BrowserWindow({
      width: PANEL_WIDTH, height: 120, show: false, title: 'Terminal Canvas', frame: false, transparent: true,
      resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      webPreferences: { preload: join(__dirname, '../preload/quick.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
    })
    const wc = made.webContents
    // Over a full-screen app too. `skipTransformProcessType`: without it the app loses its Dock icon while this is up.
    if (process.platform === 'darwin') made.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    besideTheApp.add(made)
    // Only the keyboard it had since it was last shown: shown without it, it has none to lose, and a late word about the time before is not about now.
    made.on('focus', () => { keyed = true })
    made.on('blur', () => { if (!keyed || asked) return; if (made.isVisible()) blurred = Date.now(); hide() })
    // Made again the next time it is asked for.
    wc.on('render-process-gone', () => { if (!made.isDestroyed()) made.destroy() })
    made.on('closed', () => { if (panel !== made) return; panel = null; ear.gone(); watch(); lateness() })
    wc.on('will-navigate', (event) => event.preventDefault())
    wc.on('will-attach-webview', (event) => event.preventDefault())
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    // The app menu's Copy, Paste and Undo go to the app's own window, which is not where the keyboard is.
    wc.setIgnoreMenuShortcuts(true)
    wc.on('before-input-event', (event, input) => {
      const command = process.platform === 'darwin' ? input.meta && !input.control : input.control && !input.meta
      if (input.type !== 'keyDown' || !command || input.alt) return
      const key = input.key.toLowerCase()
      const act = { c: () => wc.copy(), x: () => wc.cut(), v: () => wc.pasteAndMatchStyle(), a: () => wc.selectAll(), z: () => (input.shift ? wc.redo() : wc.undo()), w: () => hide(), q: () => app.quit() }[key]
      if (act === undefined) return
      event.preventDefault()
      act()
    })
    const devServerUrl = process.env['ELECTRON_RENDERER_URL']
    void (devServerUrl ? made.loadURL(`${devServerUrl}/one/voice/panel/panel.html`) : made.loadFile(join(__dirname, '../renderer/one/voice/panel/panel.html')))
      .catch((error: unknown) => console.warn('[voice] the panel did not load', error))
    return made
  }

  function show(keyboard: boolean): void {
    if (panel === null || panel.isDestroyed()) panel = make()
    place()
    keyed = panel.isFocused()
    // `show()` would bring the whole app forward.
    panel.showInactive()
    if (keyboard) { panel.focus(); panel.webContents.focus(); panel.webContents.send(PANEL.SHOWN) }
    if (appWindow() === null) openHidden()
    watch()
    lateness()
    tell()
  }
  function hide(): void {
    unsay()
    if (panel !== null && !panel.isDestroyed() && panel.isVisible()) { panel.webContents.send(PANEL.GONE); panel.hide() }
    watch()
    lateness()
  }

  /* ── Who may speak ─────────────────────────────────────────────────────── */

  const fromPanel = (event: IpcMainEvent | IpcMainInvokeEvent): boolean => panel !== null && !panel.isDestroyed() && event.senderFrame === panel.webContents.mainFrame
  ipcMain.handle(IPC.QUICK_VIEW, (event, next: QuickNews | null) => {
    const win = appWindow()
    if (win !== null && event.senderFrame === win.webContents.mainFrame) { if (next === null) going = false; heard(next) }
  })
  ipcMain.handle(PANEL.HELLO, (event) => (fromPanel(event) ? state() : null))
  ipcMain.handle(PANEL.ASK, (event, asked: unknown): Promise<QuickAnswer> | QuickAnswer => {
    const what = fromPanel(event) ? parseQuickAsk(asked) : null
    return what === null ? { ok: false, reason: 'That could not be read' } : ask(what)
  })
  const name = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 40
  ipcMain.handle(PANEL.LISTEN, async (event, id: unknown): Promise<ListenAnswer> => {
    if (!fromPanel(event) || !name(id)) return { ok: false, reason: 'That could not be read' }
    asked = true
    try { return await ear.listen(id) } finally { asked = false; if (open() && panel?.isFocused() === false) panel.focus() }
  })
  ipcMain.on(PANEL.SOUND, (event, id: unknown, samples: unknown) => { if (fromPanel(event) && open() && name(id) && samples instanceof Float32Array) ear.sound(id, samples) })
  ipcMain.on(PANEL.DONE, (event, id: unknown) => { if (fromPanel(event) && name(id)) ear.done(id) })
  ipcMain.on(PANEL.DROP, (event, id: unknown) => { if (fromPanel(event) && name(id)) ear.drop(id) })
  ipcMain.on(PANEL.VOICE, (event, what: unknown) => {
    const act = fromPanel(event) ? VOICE_ACTS.find((a) => a === what) : undefined
    if (act === 'get') void ear.model.get()
    if (act === 'stop') ear.model.stop()
    if (act === 'mic') { ear.micSettings(); hide() }
  })
  ipcMain.on(PANEL.CLOSE, (event) => { if (fromPanel(event)) hide() })
  ipcMain.on(PANEL.SIZE, (event, tall: unknown) => { if (fromPanel(event) && typeof tall === 'number' && Number.isFinite(tall) && tall !== height) { height = tall; place() } })

  return {
    toggle: (from) => {
      if (open() && panel?.isFocused() === true) { hide(); return }
      if (from === 'click' && !open() && Date.now() - blurred < SAME_PRESS_MS) return
      unsay()
      show(true)
    },
    closedAtWork: () => closed,
    mind,
    quitting: () => { quitting = true }
  }
}
