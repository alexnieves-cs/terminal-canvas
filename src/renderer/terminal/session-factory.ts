import { findLinks } from '@shared/link-scan'
import { findLineRow } from '@shared/find-line'
import type { PanelId } from '@shared/types'
import type { SessionFactory, SessionHandle, TerminalOptions } from '@renderer/session/panel-session'
import {
  attachTerminal,
  createTerminal,
  detachTerminal,
  disposeTerminal,
  type TerminalHandles
} from './create-terminal'
import { readPicture } from './picture'

/** The letter size createTerminal starts with, for a session no setting has reached. */
const BASE_FONT = 13
/**
 * M1123. The grid a panel of this size starts with. A panel draws with WebGL, whose cells are whole pixels, and
 * without it they are not: on a screen of one pixel a point that is ten columns in a hundred. So a terminal nobody
 * sees measures with a context, once for all that ask the same in one go. It is a new one each time: a used one is
 * still as wide as its last text, and only a line of CSS (`panel-terminal.css`, min-width) would keep that out. Its context is given up at once and not left to be
 * collected, because a window has 16 and the next one would push out one that is in use.
 */
const measured = new Map<string, { cols: number; rows: number }>()
/** What decides a cell's size, and `scrollback` because without any the bar takes no room. */
const MEASURED = ['fontSize', 'fontFamily', 'lineHeight', 'letterSpacing', 'scrollback']
function gridIn(slot: HTMLElement, className: string, like: TerminalOptions): { cols: number; rows: number } {
  const options = Object.fromEntries(MEASURED.filter((key) => like[key] !== undefined).map((key) => [key, like[key]]))
  const asked = JSON.stringify([slot.clientWidth, slot.clientHeight, window.devicePixelRatio, options])
  const known = measured.get(asked)
  if (known !== undefined) return known
  const handles = createTerminal()
  Object.assign(handles.term.options, options)
  const host = document.createElement('div')
  host.className = className
  slot.appendChild(host)
  attachTerminal(handles, host)
  const grid = { cols: handles.term.cols, rows: handles.term.rows }
  for (const canvas of host.querySelectorAll('canvas')) canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
  host.remove()
  // A moment later: xterm finishes opening in a timer of its own, and throws there if it is already gone.
  setTimeout(() => disposeTerminal(handles), 100)
  // Only for the ones that start together: a theme or a setting may change the room there is.
  if (measured.size === 0) setTimeout(() => measured.clear(), 1000)
  measured.set(asked, grid)
  return grid
}

/** A shown terminal's letters: below this nobody reads them, above it a small grid shouts. */
const SHOWN_FONT = { min: 6, max: 26 }
/** Kept free at the right for xterm's own scrollbar, as FitAddon does. */
const SCROLLBAR = 14

/**
 * The real SessionHandle: xterm behind the interface the registry sees.
 *
 * The host div is created once, detached, and reused forever. Tiering moves
 * this node in and out of the document; it never recreates it, because
 * term.open() is not repeatable and everything xterm has drawn lives inside.
 */
function createHandle(id: PanelId): SessionHandle {
  const host = document.createElement('div')
  host.className = 'panel__terminal'
  host.dataset.panelId = id

  let handles: TerminalHandles | null = null
  // M52. The shell's prompt marks, for navigation and "copy last output".
  const prompts: import('@xterm/xterm').IMarker[] = []
  let commandMarker: import('@xterm/xterm').IMarker | null = null
  let lastCommand: import('@xterm/xterm').IMarker | null = null
  let lastEnd: import('@xterm/xterm').IMarker | null = null

  // M44. Options set through configure() BEFORE the terminal is created — a
  // carded panel that has never gone live. Applied when createTerminal first
  // runs, so configure never forces an early Terminal (and its addons) into
  // existence just to set a font size.
  let pendingOptions: TerminalOptions = {}

  // M1120. The slot it is shown in while it is away from its panel.
  let shownIn: HTMLElement | null = null
  let typable = true
  let gate: ((text: string) => void) | null = null
  let pasting = false

  const baseFont = (): number => (typeof pendingOptions['fontSize'] === 'number' ? pendingOptions['fontSize'] : BASE_FONT)
  const screenOf = (h: TerminalHandles): HTMLElement | null => h.term.element?.querySelector<HTMLElement>('.xterm-screen') ?? null

  /** Size the letters so the grid it HAS fills `slot`. Never fits: that would change the grid and signal the process. */
  const fillSlot = (h: TerminalHandles, slot: HTMLElement): void => {
    const pad = getComputedStyle(slot)
    const px = (v: string): number => parseFloat(v) || 0
    const room = {
      w: slot.clientWidth - px(pad.paddingLeft) - px(pad.paddingRight) - SCROLLBAR,
      h: slot.clientHeight - px(pad.paddingTop) - px(pad.paddingBottom)
    }
    const screen = screenOf(h)
    if (screen === null || room.w <= 0 || room.h <= 0) return
    const now = h.term.options.fontSize ?? BASE_FONT
    const guess = now * Math.min(room.w / (screen.offsetWidth || 1), room.h / (screen.offsetHeight || 1))
    // Half sizes: a cell is a whole number of device pixels, so finer steps change nothing but the rounding.
    let size = Math.min(SHOWN_FONT.max, Math.max(SHOWN_FONT.min, Math.floor(guess * 2) / 2 + 0.5))
    h.term.options.fontSize = size
    while (size > SHOWN_FONT.min && (screen.offsetWidth > room.w || screen.offsetHeight > room.h)) {
      size -= 0.5
      h.term.options.fontSize = size
    }
    // The whole width, so the scrollbar is at the edge and not where the last column ends.
    host.style.width = '100%'
    host.style.height = `${screen.offsetHeight}px`
  }

  const ensure = (): TerminalHandles => {
    if (!handles) {
      handles = createTerminal()
      if (Object.keys(pendingOptions).length > 0) Object.assign(handles.term.options, pendingOptions)
      // M51. Paths and URLs in the buffer become links: underlined on hover,
      // opened on Cmd-click ONLY (a plain click stays a click — agent TUIs
      // use clicks), and never by this process: the renderer sends the text
      // it underlined and the panel it came from, and main decides and
      // opens (link:open). The hover writes `data-link-hover` on the host,
      // which is what verify:panels hover.1 reads to prove the corrected
      // hover landed on the cell it meant.
      const term = handles.term
      term.attachCustomKeyEventHandler((event) => {
        if (!typable) return false
        // On this screen Cmd+Escape hands it back. xterm would also send its program a bare Escape,
        // which interrupts the agent. In its panel nothing changes.
        return !(shownIn !== null && event.metaKey && event.key === 'Escape')
      })
      // M52. OSC 133 marks — emitted by the shell main decorated, never by
      // this app's own bytes. A marker per prompt (A), the command's own
      // marker at C, and on D a decoration on it: a gutter rib, --ok or
      // --fail by exit status. Markers and decorations only: no text is kept
      // here and nothing bumps registry.version(); the ledger row is main's.
      term.parser.registerOscHandler(133, (data) => {
        const kind = data[0]
        const payload = data.length > 1 && data[1] === ';' ? data.slice(2) : ''
        if (kind === 'A') {
          const m = term.registerMarker(0)
          if (m) prompts.push(m)
          return true
        }
        if (kind === 'C') { commandMarker = term.registerMarker(0) ?? null; return true }
        if (kind === 'D') {
          const at = commandMarker ?? prompts[prompts.length - 1]
          const exit = payload === '' ? null : Number(payload)
          if (at && !at.isDisposed) {
            const dec = term.registerDecoration({ marker: at, x: 0, width: 1, layer: 'top' })
            dec?.onRender((el) => {
              el.classList.add('cmd-mark', exit === 0 ? 'cmd-mark--ok' : 'cmd-mark--fail')
              el.dataset['cmdExit'] = exit === null ? '' : String(exit)
              el.title = exit === 0 ? 'exit 0' : `exit ${exit ?? '?'}`
            })
          }
          lastEnd = term.registerMarker(0) ?? null
          lastCommand = commandMarker
          commandMarker = null
          return true
        }
        return true
      })
      term.registerLinkProvider({
        provideLinks(y, callback) {
          const line = term.buffer.active.getLine(y - 1)
          if (!line) { callback(undefined); return }
          const text = line.translateToString(true)
          const found = findLinks(text)
          if (found.length === 0) { callback(undefined); return }
          callback(found.map((l) => ({
            range: { start: { x: l.start + 1, y }, end: { x: l.end, y } },
            text: l.text,
            decorations: { underline: true, pointerCursor: true },
            activate(event: MouseEvent, target: string) {
              if (!event.metaKey) return
              void window.canvas.links.open({ panelId: id, target })
            },
            hover() { host.dataset['linkHover'] = l.text },
            leave() { delete host.dataset['linkHover'] }
          })))
        }
      })
    }
    return handles
  }

  return {
    host,
    attach() {
      const h = ensure()
      // The caller has already put host into the document; open() measures it.
      attachTerminal(h, host)
    },
    detach() {
      if (handles) detachTerminal(handles)
      host.remove()
    },
    write(data, drawn) {
      ensure().term.write(data, drawn)
    },
    size() {
      // Deliberately NOT ensure(): a Terminal that has been constructed but
      // never opened reports xterm's 80x24 default, and this number is handed
      // straight to pty.create. That is exactly the fabricated grid "fit before
      // spawn" exists to prevent — and it would be silent, since 80x24 is a
      // perfectly plausible answer. Only attachSlot() calls this, and only
      // after attach(); anything else is a caller bug, so say so loudly.
      if (!handles) throw new Error(`panel ${id}: size() called before attach()`)
      return { cols: handles.term.cols, rows: handles.term.rows }
    },
    refit() {
      // Guarded rather than ensure()d, for the same reason size() is: a
      // Terminal that was never opened has no host box to fit against, and
      // constructing one here would only produce xterm's 80x24 default.
      if (handles) handles.fitAddon.fit()
    },
    tail(lines) {
      if (!handles) return []
      // Read xterm's own parsed grid rather than keeping a second copy of every
      // byte and hand-rolling an ANSI stripper.
      //
      // M63 (backlog #53, rewritten down): ROWS AS ROWS. The last `lines`
      // rows of the VIEWPORT, interior blank rows kept and only the trailing
      // blank rows trimmed — so a full-screen TUI's card shows the bottom of
      // its real screen with its layout intact, rather than six non-empty
      // fragments of a box frame gathered from wherever they were. Right-
      // trimmed only: leading spaces are the layout.
      const buffer = handles.term.buffer.active
      const rowAt = (i: number): string => buffer.getLine(i)?.translateToString(true).replace(/\s+$/, '') ?? ''
      // Anchor on the LAST NON-EMPTY row (a shell's prompt sits above a
      // screenful of blank rows; a TUI's bottom border is its last row), then
      // take `lines` rows upward from it, blanks included.
      let bottom = buffer.length - 1
      while (bottom >= 0 && rowAt(bottom) === '') bottom -= 1
      const rows: string[] = []
      for (let i = bottom; i >= 0 && rows.length < lines; i--) rows.unshift(rowAt(i))
      return rows
    },
    // M112. `@xterm/addon-serialize` was tried here first and dropped: its
    // own decision between a `\r\n` and a soft continuation is driven by
    // exactly the same `isWrapped` flag this method reads directly, but it
    // reconstructs the WHOLE buffer as one VT-styled string, including
    // colours and cursor-movement escapes — none of which survive main's
    // `stripAnsi` a moment after this crosses the wire, so the fidelity the
    // addon exists to provide is discarded before it is ever read. Worse,
    // in the actual failure this milestone chased, a display wrap came
    // back as a genuine `\r\n` (the addon's own reconstruction, not
    // `isWrapped` itself, was the ambiguous part), which split a secret
    // across two lines and defeated `redactSecrets` (it does not, by
    // design, match across a real line break — shared/redact.ts is also
    // memory-store.ts's, the broker audit's, the diagnostics bundle's and
    // browser-read.ts's).
    //
    // `isWrapped` is the authoritative signal FOR PROGRAM OUTPUT (xterm's
    // own auto-wrap correctly marks the continuation row), but it is not
    // the whole story: reproduced directly against a real `/bin/zsh -l`
    // (node-pty, cols=93) — zsh's own line editor (ZLE) redraws a typed
    // command line that exceeds the terminal width using its OWN cursor
    // positioning, not the terminal's auto-wrap, so the continuation row
    // it draws reports `isWrapped: false` even though it is, visibly, the
    // rest of the same line the user typed. A secret echoed back while
    // being typed — exactly what an interactive shell does — can wrap
    // this way and `isWrapped` alone will not catch it; this was caught
    // only because `verify:panels export.2` drives a REAL zsh, not a
    // synthetic terminal. The second signal below closes that gap: a row
    // that fills the terminal EXACTLY edge-to-edge (its trimmed length
    // equals the current column count) is, on its own, an unusual thing
    // for a line to do by coincidence — every well-behaved wrap (zsh's
    // included) produces exactly this shape, since that is what "ran out
    // of room" looks like — so it is treated as a continuation whether or
    // not `isWrapped` agrees. Ordinary content ending precisely at the
    // terminal's current width is the one case this can misjudge; that
    // rare, cosmetic cost is preferred to a secret escaping the gate.
    // Final review, MINOR: `term.buffer.active` is xterm's ALTERNATE buffer
    // whenever the panel is running a full-screen program (vim, less, a TUI
    // dashboard — anything that enters the alt-screen). The alternate buffer
    // carries no scrollback at all, only the rows currently on screen, so an
    // export taken mid-vim returns the visible pane, not the 10 000-row
    // history the palette's subtitle promises for the ordinary case. This is
    // a truth-in-labelling gap, not a bug: reading the NORMAL buffer instead
    // would export text the alt-screen program is not showing, which is a
    // worse answer. `commands.ts`'s export row subtitle says so.
    serialize() {
      if (!handles) return null
      const { term } = handles
      const buffer = term.buffer.active
      const cols = term.cols
      // Same read as tail() above (translateToString(true), the trimmed
      // form) — the whole buffer instead of the last few rows.
      let out = ''
      let previousRow = ''
      for (let i = 0; i < buffer.length; i++) {
        const line = buffer.getLine(i)
        const row = line ? line.translateToString(true) : ''
        if (i > 0) out += (line?.isWrapped || previousRow.length === cols) ? '' : '\r\n'
        out += row
        previousRow = row
      }
      return out
    },
    focus() {
      handles?.term.focus()
    },
    onInput(listener) {
      ensure().term.onData((data) => listener(data, pasting))
    },
    getSelection() {
      return handles?.term.getSelection() ?? ''
    },
    paste(data) {
      // term.paste, not a raw pty.write: xterm wraps the payload in
      // bracketed-paste markers when the app has enabled them, and
      // normalises CRLF/LF to CR. Writing raw makes every newline in a
      // multi-line prompt submit as a separate Enter, so pasting a prompt
      // into `claude` fires off several partial prompts instead of one.
      if (gate !== null) gate(data)
      else this.pasteThrough(data, 'program')
    },
    pasteThrough(data, by) {
      const { term } = ensure()
      // term.paste reports its text through onData before it returns.
      pasting = by === 'program'
      try { term.paste(data) } finally { pasting = false }
    },
    gatePaste(next) { gate = next },
    takesBlocks: () => handles?.term.modes.bracketedPasteMode ?? false,
    measureIn(box) {
      const h = ensure()
      // The panel's own frame and slot, borders and all: one column too many is a resize when it is next on the canvas.
      const away = document.createElement('div')
      away.className = 'panel pf pf--kind-terminal'
      away.dataset['liveSlot'] = ''
      away.style.cssText = `position:fixed;visibility:hidden;left:-100000px;top:0;width:${box.width}px;height:${box.height}px`
      const slot = document.createElement('div')
      slot.className = 'pf__body panel__slot'
      away.appendChild(slot)
      document.body.appendChild(away)
      const grid = gridIn(slot, host.className, h.term.options as TerminalOptions)
      slot.appendChild(host)
      // Opened here, where its letters can be measured; it draws nothing until somebody shows it.
      attachTerminal(h, host, { fit: false, gpu: false })
      h.term.resize(grid.cols, grid.rows)
      host.remove()
      away.remove()
    },
    present(slot) {
      const h = ensure()
      if (shownIn !== slot) {
        shownIn = slot
        slot.appendChild(host)
        attachTerminal(h, host, { fit: false })
      }
      fillSlot(h, slot)
    },
    withdraw() {
      if (shownIn === null) return
      shownIn = null
      if (handles) {
        // While it is still in the document, so the cells are measured at the panel's size before it is fitted there.
        handles.term.options.fontSize = baseFont()
        handles.term.blur()
        detachTerminal(handles)
      }
      host.style.width = ''
      host.style.height = ''
      host.remove()
    },
    setTypable(on) {
      typable = on
      const { textarea } = ensure().term
      // Not `disabled` and not `disableStdin`: the first drops the selection's focus, the second also
      // silences the answers a program asks its terminal for. Tab must not land where Tab cannot leave.
      if (textarea) textarea.tabIndex = on ? 0 : -1
    },
    picture(rows) {
      return handles === null ? null : readPicture(handles.term, rows)
    },
    locate(word) {
      if (!handles) return null
      const { term } = handles
      const buffer = term.buffer.active
      // Search the VISIBLE rows and return a row index relative to the top of
      // the screen: a screen coordinate needs a screen row, not a buffer row.
      for (let row = 0; row < term.rows; row++) {
        const line = buffer.getLine(buffer.viewportY + row)
        if (!line) continue
        const col = line.translateToString(true).indexOf(word)
        if (col !== -1) return { col, row }
      }
      return null
    },
    cellSize() {
      if (!handles) return { width: 0, height: 0 }
      const { term } = handles
      const screen = term.element?.querySelector('.xterm-screen') as HTMLElement | null
      if (!screen) return { width: 0, height: 0 }
      // offsetWidth/offsetHeight are LAYOUT pixels — unaffected by an
      // ancestor's CSS transform, which is exactly the property needed here
      // and the same blindness xterm's own dimensions.css.cell.width has.
      // Deriving from the rendered screen rather than reading a private field
      // keeps this honest if the font metrics ever change.
      return {
        width: screen.offsetWidth / (term.cols || 1),
        height: screen.offsetHeight / (term.rows || 1)
      }
    },
    scrollPosition() {
      return handles?.term.buffer.active.viewportY ?? 0
    },
    configure(options) {
      // Object.assign onto term.options is xterm's supported mutate path and
      // works before open() (the options live on the Terminal, not the DOM) —
      // but do NOT ensure(): a carded panel that never went live must not get
      // a Terminal built just to configure it. Merge into pending and apply
      // live only if the terminal already exists.
      Object.assign(pendingOptions, options)
      if (handles) {
        // M1120. Shown away from its panel its letters are sized to that slot; the new size waits for the way back.
        const { fontSize, ...rest } = options
        Object.assign(handles.term.options, shownIn !== null && fontSize !== undefined ? rest : options)
        // M45. A theme change on an OPENED terminal repaints explicitly, the
        // same refresh(0, rows - 1) attachTerminal carries for a re-attach:
        // under WebGL the option setter re-derives the palette but a fresh
        // paint of every row is what makes the old colours actually leave
        // the screen. A never-opened terminal has nothing to repaint and
        // paints in the new theme on its first attach.
        if ('theme' in options && handles.opened) handles.term.refresh(0, handles.term.rows - 1)
      }
    },
    options() {
      return { ...pendingOptions }
    },
    jumpPrompt(direction) {
      if (!handles) return false
      const term = handles.term
      const top = term.buffer.active.viewportY
      const live = prompts.filter((m) => !m.isDisposed).map((m) => m.line)
      const target = direction < 0
        ? live.filter((l) => l < top).pop()
        : live.find((l) => l > top)
      if (target === undefined) return false
      term.scrollToLine(target)
      return true
    },
    revealLine(text) {
      // M853 (WF3). A search hit names a LINE, so the panel finds its own row
      // (findLineRow), scrolls it to the middle of the view and selects it, so
      // the eye lands on it. A view change only: nothing reaches the PTY. A
      // terminal never opened this run (dormant, carded) has no buffer, and
      // answers false; the camera move is then the whole answer.
      if (!handles) return false
      const { term } = handles
      const buf = term.buffer.active
      const rows: string[] = []
      for (let y = 0; y < buf.length; y += 1) rows.push(buf.getLine(y)?.translateToString(true) ?? '')
      const row = findLineRow(rows, text)
      if (row === null) return false
      term.scrollToLine(Math.max(0, row - Math.floor(term.rows / 2)))
      term.select(0, row, term.cols)
      return true
    },
    lastCommandOutput() {
      if (!handles || !lastCommand || !lastEnd || lastCommand.isDisposed || lastEnd.isDisposed) return null
      const buf = handles.term.buffer.active
      const lines: string[] = []
      for (let y = lastCommand.line + 1; y < lastEnd.line; y += 1) {
        const line = buf.getLine(y)
        if (line) lines.push(line.translateToString(true))
      }
      return lines.join('\n')
    },
    dispose() {
      if (handles) disposeTerminal(handles)
      handles = null
      host.remove()
    }
  }
}

export function createSessionFactory(): SessionFactory {
  return { create: createHandle }
}
