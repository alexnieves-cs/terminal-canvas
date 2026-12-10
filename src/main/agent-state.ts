/**
 * The agent-state detector: a BEL scanner and a state machine, both pure.
 *
 * This module imports nothing IMPURE at runtime — not electron, not node-pty,
 * not node:fs. Its one runtime import is shared/studio/agent-signal.ts (M704),
 * which is itself pure and imports only a type. That is deliberate and
 * load-bearing: it is what puts the pieces most able to be subtly wrong into
 * the cheapest, fastest verify tier the repo has, next to tmux-args.ts and
 * presets.ts. If this file ever needs a PTY or a window, the impure part
 * belongs in pty-manager.ts.
 */

// Type-only, and it must stay that way: an erased import keeps this module's
// runtime dependencies down to the one pure module below.
import type { AgentState } from '../shared/types'
// M704. Universal agent state: OSC 9, 9;4, 99 and 777 bodies are read by the
// same pure functions the Command prototype tests (verify:command), so the
// app and the prototype cannot disagree about what a notification says.
import { oscSignal, type Signal } from '../shared/studio/agent-signal'

/**
 * Where the scanner is in the escape grammar. It has to be carried BETWEEN
 * calls: output is flushed every 16ms, so an OSC body can straddle two
 * chunks, and a per-chunk function would re-enter the tail of a window title
 * as ordinary text and ring a bell on a title change — intermittently, and
 * only under load, which is the worst shape a bug can have.
 */
export type ScanState = 'text' | 'esc' | 'osc' | 'osc-esc' | 'dcs' | 'dcs-esc' | 'csi' | 'esc-1'

export const INITIAL_SCAN: ScanState = 'text'

const BEL = 0x07
const ESC = 0x1b

/**
 * Counts genuine terminal bells in `chunk`, skipping the ones that are merely
 * an OSC or DCS string terminator.
 *
 * `ESC ] 0 ; <title> BEL` sets the window title, and Claude Code emits exactly
 * that. A plain `indexOf('\x07')` therefore reports a bell on every title
 * change: the panel's border flashes constantly, for a reason no user could
 * diagnose and no log would explain. This is the one piece of real work the
 * spec's "put the detector at the choke point" decision costs.
 *
 * Returns the count, not a boolean, because the caller may want to know that
 * output was noisy; deduping into a single state change is the state
 * machine's job, not this function's.
 */
export function scanForBell(
  state: ScanState,
  chunk: string
): { state: ScanState; bells: number } {
  const r = scanChunk({ state, osc: '' }, chunk)
  return { state: r.pos.state, bells: r.bells }
}

/**
 * M52. The scanner's POSITION: the grammar state plus the OSC body being
 * accumulated, because an OSC 133 mark can straddle a 16ms flush boundary
 * and has to complete on the next chunk. Only a body that can still be an
 * OSC 133 mark is kept (the prefix is checked as it arrives, and the body is
 * capped), so a window title costs nothing and the hot path stays a byte
 * loop.
 *
 * M704. The same holds for the four agent signals (OSC 9, 9;4, 99, 777):
 * their prefixes are kept too, and a title, a cwd report (OSC 7) or a
 * hyperlink (OSC 8) is still poisoned on its first bytes. `kitty` is OSC 99's
 * chunked-notification text, carried between bodies until the last chunk.
 */
export interface ScanPos { state: ScanState; osc: string; kitty?: string; screen?: string }
export const INITIAL_POS: ScanPos = { state: 'text', osc: '' }

/** An OSC 133 mark: prompt start, prompt end, command start (with the command), command end (with the exit code). */
export type OscMark =
  | { kind: 'A' }
  | { kind: 'B' }
  | { kind: 'C'; command: string }
  | { kind: 'D'; exit: number | null }

const OSC_PREFIX = '133;'
const OSC_MAX = 4096
// M704. Every body worth keeping starts with one of these. OSC_PREFIX is
// first and its handling is unchanged: a 133 body still goes to markOf.
const KEEP_PREFIXES: readonly string[] = [OSC_PREFIX, '9;', '99;', '777;']
const KEEP_PREFIX_MAX = 4

/** Whether `body` is still a prefix of, or starts with, a body worth keeping. */
function worthKeeping(body: string): boolean {
  for (const p of KEEP_PREFIXES) {
    if (body.length >= p.length ? body.startsWith(p) : p.startsWith(body)) return true
  }
  return false
}

function markOf(body: string): OscMark | null {
  if (!body.startsWith(OSC_PREFIX)) return null
  const rest = body.slice(OSC_PREFIX.length)
  const kind = rest[0]
  const payload = rest.length > 1 && rest[1] === ';' ? rest.slice(2) : ''
  if (kind === 'A') return { kind: 'A' }
  if (kind === 'B') return { kind: 'B' }
  if (kind === 'C') {
    let command = payload
    try { command = decodeURIComponent(payload) } catch { /* the hook percent-encodes; a stray % is kept as typed */ }
    return { kind: 'C', command }
  }
  if (kind === 'D') {
    const n = payload === '' ? null : Number(payload)
    return { kind: 'D', exit: n === null || !Number.isFinite(n) ? null : n }
  }
  return null
}

/**
 * M809. Claude Code's permission ask, read off the screen. The CLI draws
 * "Do you want to proceed?" (or "...make this edit to x?", "...create x?")
 * with a selector on "1. Yes" beneath it, and only rings, or runs its
 * Notification hook, about 6 s later (measured on 2.1.337, M849's
 * recordings). On `auto` in a terminal it does not recognise it never rings
 * at all. So the screen is the first and sometimes the only signal.
 *
 * The match needs the question AND the selector on its first answer, in that
 * order and close together, so an agent's prose that merely asks "do you want
 * to ...?" is not a request. The words arrive separated by cursor moves (CSI
 * ...G) rather than spaces, which is why CSI and charset escapes are skipped
 * as a gap and not read as text.
 */
const SCREEN_ASK = /Do you want to ([^?]{1,160})\?\s{0,40}❯\s{0,8}1\.\s{0,8}Yes/
/** Enough of the screen's recent text to hold the question and the selector. */
const SCREEN_TAIL = 320

/**
 * scanForBell with a position and the OSC 133 marks it saw. A mark's own BEL
 * terminator is NOT a bell — the trap scanForBell exists for holds for the
 * marks too. Runs on every chunk at the choke point and must never bump
 * anything higher-frequency than the per-command events it yields.
 *
 * M704. `signals` are the agent signals the chunk completed, in order:
 * notifications (OSC 9, 99, 777) and progress (OSC 9;4), read by
 * agent-signal.ts's `oscSignal`. Their BEL terminator is not a bell either.
 */
export function scanChunk(pos: ScanPos, chunk: string): { pos: ScanPos; bells: number; marks: OscMark[]; ends: number[]; signals: Signal[] } {
  let bells = 0
  let s = pos.state
  let osc = pos.osc
  let kitty = pos.kitty ?? ''
  // M809. Printable text only, a cursor move or a line break read as a gap.
  let screen = pos.screen ?? ''
  const screenFrom = screen.length
  const gap = (): void => { if (screen !== '' && !screen.endsWith(' ')) screen += ' ' }
  const marks: OscMark[] = []
  const signals: Signal[] = []
  // M306. Where each mark's terminator ENDS in this chunk, parallel to
  // `marks` — a separate array so a mark's own shape (which verifiers compare
  // whole) is unchanged. It is what lets a command's captured output be the
  // bytes between C and D rather than whole chunks with the prompt attached.
  const ends: number[] = []
  let i = 0
  const endOsc = (): void => {
    const mark = markOf(osc)
    if (mark) { marks.push(mark); ends.push(i + 1) }
    else if (osc !== '' && !osc.startsWith(OSC_PREFIX) && worthKeeping(osc)) {
      const read = oscSignal(osc, { mode: 'text', body: '', kitty })
      kitty = read.kitty
      if (read.signal) signals.push(read.signal)
    }
    osc = ''
  }
  const take = (c: number): void => {
    // Accumulate only while the body can still be a mark or an agent signal:
    // a prefix must match as it arrives, and the whole body is capped. A body
    // KEEP_PREFIX_MAX long has matched a prefix at every byte on its way in,
    // so past that length only the cap is checked.
    if (osc.length >= OSC_MAX) return
    const next = osc + String.fromCharCode(c)
    if (osc.length >= KEEP_PREFIX_MAX || worthKeeping(next)) osc = next
    else osc = '\u0000' // poisoned: cannot become a mark or a signal, and never matches a prefix
  }
  for (i = 0; i < chunk.length; i += 1) {
    const c = chunk.charCodeAt(i)
    switch (s) {
      case 'text':
        if (c === ESC) s = 'esc'
        else if (c === BEL) bells += 1
        else if (c >= 0x20 && c !== 0x7f) screen += chunk[i]
        else gap()
        break
      case 'csi':
        // M809. A CSI's parameters are not text; its final byte ends it. A
        // cursor move between two words is read as the space it stands for.
        if (c >= 0x40 && c <= 0x7e) { s = 'text'; gap() }
        else if (c === ESC) s = 'esc'
        break
      case 'esc-1':
        // M809. ESC ( B and friends: one designator byte, not text.
        s = 'text'
        break
      case 'esc':
        // ESC ] opens an OSC string; ESC P (DCS), ESC X (SOS), ESC ^ (PM) and
        // ESC _ (APC) all open string bodies terminated only by ST. Everything
        // else — CSI included — is a short sequence that cannot contain a BEL,
        // so returning to text is both correct and the safe direction.
        if (c === 0x5d) { s = 'osc'; osc = '' }
        else if (c === 0x50 || c === 0x58 || c === 0x5e || c === 0x5f) s = 'dcs'
        else if (c === ESC) s = 'esc'
        // M809. CSI and the charset designators carry no BEL either; they
        // get their own states only so their bytes are kept out of `screen`.
        else if (c === 0x5b) s = 'csi'
        else if (c === 0x28 || c === 0x29 || c === 0x2a || c === 0x2b || c === 0x23 || c === 0x25) s = 'esc-1'
        else { s = 'text'; gap() }
        break
      case 'osc':
        // An OSC string is terminated by BEL *or* by ST. This BEL is the
        // terminator, not a bell — it is the whole trap.
        if (c === BEL) { s = 'text'; endOsc() }
        else if (c === ESC) s = 'osc-esc'
        else take(c)
        break
      case 'osc-esc':
        if (c === 0x5c) { s = 'text'; endOsc() } // ST
        else if (c === ESC) s = 'osc-esc'
        else { s = 'osc'; take(c) }
        break
      case 'dcs':
        // DCS is terminated ONLY by ST. A BEL inside one is body content and
        // is ignored — the safe direction: a missed bell is quiet, a spurious
        // one is a flashing border.
        if (c === ESC) s = 'dcs-esc'
        break
      case 'dcs-esc':
        if (c === 0x5c) s = 'text'
        else if (c === ESC) s = 'dcs-esc'
        else s = 'dcs'
        break
    }
  }
  // M809. One ask per drawing: the text that made the match is dropped, so a
  // repaint of the same dialog asks again (harmless, wants-you is sticky) but
  // the tail never matches twice on the same bytes.
  if (screen.length > screenFrom) {
    const found = SCREEN_ASK.exec(screen)
    if (found !== null) {
      signals.push({ source: 'output', state: 'wants-you', ask: `Do you want to ${found[1].replace(/\s+/g, ' ').trim()}?` })
      screen = screen.slice(found.index + found[0].length)
    }
  }
  if (screen.length > SCREEN_TAIL) screen = screen.slice(screen.length - SCREEN_TAIL)
  const next: ScanPos = kitty === '' ? { state: s, osc } : { state: s, osc, kitty }
  if (screen !== '') next.screen = screen
  return { pos: next, bells, marks, ends, signals }
}

/**
 * The detector's whole memory for one panel.
 *
 * `lastOutputAt` is why this is a record rather than the bare AgentState the
 * design sketch named: "no bytes for idleAfterMs" is a claim about WHEN the
 * last byte arrived, and a function handed only the current state cannot make
 * it. Carrying the scanner's position here too means one object per session
 * rather than two parallel maps that can fall out of step.
 */
export interface Detector {
  state: AgentState
  lastOutputAt: number
  /** M52: the scanner's position, not only its state — an OSC 133 mark can straddle a flush. */
  scan: ScanPos
  /** M534 (G4). When claude's Stop hook last said the turn ended; see DONE_SETTLE_MS. */
  doneAt?: number
  /**
   * M704. What the agent asked, from its terminal notification (OSC 9, 99,
   * 777). Present only in wants-you, and dropped the moment the panel leaves
   * it, so a stale question is never shown beside a working agent.
   */
  ask?: string
}

/**
 * M534. Claude redraws its prompt just after its Stop hook runs. Without a
 * settle window that repaint would turn idle straight back into busy, and
 * the idle timer would bring it back a few seconds later: a flicker on
 * every finished turn. Output this soon after `done` is the repaint.
 */
export const DONE_SETTLE_MS = 2000

export type AgentEvent =
  | { kind: 'output' }
  | { kind: 'bell' }
  /** The slow tick. Idleness is the absence of output, so only a clock can see it. */
  | { kind: 'tick' }
  /** The user acted on this panel: typed into it, or looked at it. */
  | { kind: 'acknowledge' }
  | { kind: 'exit' }
  /**
   * M534 (G4). Claude Code's own Stop hook: the turn is over. Exact where
   * idleness is a guess, so busy goes idle at once instead of after
   * idleAfterMs. wants-you stays sticky: a question still on screen is not
   * answered by the turn ending.
   */
  | { kind: 'done' }
  /**
   * M704. A terminal notification (OSC 9, 99 or 777): the agent wants you,
   * and `ask` is what it said. The bell's twin, with words.
   */
  | { kind: 'notify'; ask: string }
  /**
   * M704. OSC 9;4 progress. Active is working (busy); cleared is the end of
   * the work, which settles to idle exactly as `done` does. Neither clears
   * wants-you: a progress bar is not an answer to a question.
   */
  | { kind: 'progress'; active: boolean }

/** M704. The detector without its ask: every way out of wants-you drops it. */
function dropAsk(d: Detector): Detector {
  if (d.ask === undefined) return d
  const next = { ...d }
  delete next.ask
  return next
}

/**
 * M704. One agent signal from `scanChunk` as a state-machine event, or null
 * when it says nothing the machine acts on. Only the five AgentStates come
 * out of nextState: a signal is an input, never a new state.
 */
export function signalEvent(signal: Signal): AgentEvent | null {
  if (signal.source === 'osc9-progress') return { kind: 'progress', active: signal.state === 'busy' }
  if (signal.state === 'wants-you') return { kind: 'notify', ask: signal.ask ?? '' }
  return null
}

export function initialDetector(now: number): Detector {
  // 'starting', not 'idle': a panel that has never emitted a byte has not
  // finished anything, and painting it idle at spawn would make the very first
  // thing the user sees a lie.
  return { state: 'starting', lastOutputAt: now, scan: INITIAL_POS }
}

/**
 * The state machine:
 *
 *   starting --first bytes--> busy
 *   busy --no bytes for idleAfterMs--> idle
 *   (busy | idle) --bell--> wants-you
 *   wants-you --user input to this panel, or focus--> busy | idle
 *   (starting | busy | idle) --claude's Stop hook (M534)--> idle
 *   (busy | idle) --terminal notification, OSC 9/99/777 (M704)--> wants-you
 *   (starting | idle) --progress, OSC 9;4 (M704)--> busy
 *   (starting | busy | idle) --progress cleared (M704)--> idle
 *   any --pty exit--> exited
 *
 * Pure, and takes `now` as a parameter, so every transition above is testable
 * under plain node without a timer.
 */
export function nextState(
  prev: Detector,
  event: AgentEvent,
  now: number,
  idleAfterMs: number
): Detector {
  // Terminal. A dying process emits its last bytes AFTER onExit is known —
  // pty-manager flushes the pending buffer before announcing the exit — and a
  // detector that revived on them would leave a dead panel glowing busy for
  // the rest of the run.
  if (prev.state === 'exited') return prev
  if (event.kind === 'exit') return { ...dropAsk(prev), state: 'exited' }

  switch (event.kind) {
    case 'output':
      // wants-you is STICKY: it survives further output. A TUI repaints after
      // asking its question, so clearing on output would clear the state
      // milliseconds after setting it and the feature would never be seen.
      if (prev.state === 'idle' && prev.doneAt !== undefined && now - prev.doneAt < DONE_SETTLE_MS) return { ...prev, lastOutputAt: now }
      return {
        ...prev,
        lastOutputAt: now,
        state: prev.state === 'wants-you' ? 'wants-you' : 'busy'
      }
    case 'bell':
      // The bell is the only signal that carries INTENT. Idleness cannot tell
      // "finished" from "asked a question"; this can, which is why M6d's
      // notification will be gated on this state and not on idleness.
      return { ...prev, lastOutputAt: now, state: 'wants-you' }
    case 'notify':
      // M704. The bell with words: the same transition, and the words kept.
      // An empty ask (a notification with no text) is still a request.
      return event.ask === '' ? { ...dropAsk(prev), lastOutputAt: now, state: 'wants-you' } : { ...prev, lastOutputAt: now, state: 'wants-you', ask: event.ask }
    case 'progress':
      // M704. wants-you stays sticky either way. Active is work (busy, and
      // fresh output for the idle clock); cleared is the end of the work,
      // settling to idle exactly as `done` does.
      if (prev.state === 'wants-you') return prev
      if (event.active) return { ...prev, lastOutputAt: now, state: 'busy' }
      return { ...prev, state: 'idle', doneAt: now }
    case 'done':
      return prev.state === 'wants-you' ? prev : { ...prev, state: 'idle', doneAt: now }
    case 'tick':
      if (prev.state !== 'busy') return prev
      return now - prev.lastOutputAt >= idleAfterMs ? { ...prev, state: 'idle' } : prev
    case 'acknowledge':
      // Cleared by the user acting on the panel, never by the clock — without
      // that rule a bell from an hour ago still glows and the attention set
      // never empties. Which state it lands in is not a detail: landing on
      // busy for an agent that has finished would paint it working forever,
      // since nothing further arrives to move it along.
      if (prev.state !== 'wants-you') return prev
      return {
        ...dropAsk(prev),
        state: now - prev.lastOutputAt >= idleAfterMs ? 'idle' : 'busy'
      }
  }
}
