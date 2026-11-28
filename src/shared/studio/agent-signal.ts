import type { AgentState } from '../types'

/**
 * Stage 1 prototype (M704). Universal agent state: any agent, no adapter.
 *
 * Today the app knows an agent's state through adapters written per agent.
 * Most terminal agents already say what they are doing through escape codes
 * that terminals understand, so the canvas can read those and know the state
 * of an agent it has never heard of:
 *
 * - OSC 9 ; <text>          a notification (iTerm2). Codex sends one when it
 *                           waits for you.
 * - OSC 9 ; 4 ; <st> ; <pr> progress (ConEmu, Windows Terminal). st 1..4 is
 *                           working, 0 clears it.
 * - OSC 99 ; <meta> ; <text> a notification (kitty's protocol). `p=body` and
 *                           `d=0` chunks are joined until the last chunk.
 * - OSC 777 ; notify ; <title> ; <body>   a notification (urxvt, Ghostty,
 *                           WezTerm, foot).
 * - OSC 133 ; A/B/C/D       prompt marks, already read by main/agent-state.ts.
 *
 * And agents with hooks (Claude Code) can say it outright through the
 * control socket: `tc agent signal --event Notification --message ...`.
 *
 * A notification while the agent runs means it wants you; its text is the
 * ask. Output after that, or your keystrokes, mean it is working again.
 *
 * Pure. The scanner keeps its position between chunks, because PTY output is
 * flushed every 16 ms and an OSC body can straddle two flushes.
 */

export type SignalSource = 'osc9' | 'osc9-progress' | 'osc99' | 'osc777' | 'osc133' | 'hook' | 'output' | 'input' | 'exit'
export interface Signal { source: SignalSource; state: AgentState; ask?: string; detail?: string }

interface Pos { mode: 'text' | 'esc' | 'osc' | 'osc-esc'; body: string; kitty: string }
export const START: Pos = { mode: 'text', body: '', kitty: '' }
export type ScanPos = Pos

const ESC = '\u001b'
const BEL = '\u0007'
const MAX_BODY = 2048
const MAX_ASK = 200

/** Printable text only, collapsed and capped: an ask is shown to a person and must not carry escapes. */
export function cleanText(s: string): string {
  // eslint-disable-next-line no-control-regex
  const t = s.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim()
  return t.length > MAX_ASK ? `${t.slice(0, MAX_ASK - 1)}…` : t
}

function decodeKitty(meta: string, payload: string): string {
  return /(^|:)e=1(:|$)/.test(meta) ? (() => { try { return atob(payload) } catch { return '' } })() : payload
}

/** One complete OSC body to a signal, or null when it says nothing about state. */
/** Between an OSC 99 notification's title chunks and its body chunks, while they arrive. */
const KITTY_SPLIT = '\u001f'

export function oscSignal(body: string, pos: Pos): { signal: Signal | null; kitty: string } {
  const semi = body.indexOf(';')
  const code = semi === -1 ? body : body.slice(0, semi)
  const rest = semi === -1 ? '' : body.slice(semi + 1)
  if (code === '9') {
    const prog = /^4;(\d)(?:;(\d{1,3}))?$/.exec(rest)
    if (prog) {
      const st = Number(prog[1])
      if (st === 0) return { signal: { source: 'osc9-progress', state: 'idle', detail: 'progress cleared' }, kitty: pos.kitty }
      return { signal: { source: 'osc9-progress', state: 'busy', detail: prog[2] ? `${prog[2]}%` : 'working' }, kitty: pos.kitty }
    }
    // ConEmu's other OSC 9 commands (9;1 sleep, 9;3 tab title, 9;9 the cwd a
    // Windows prompt reports, ...) are numbered the same way and are not
    // notifications. Reading 9;9;C:\src as "wants you" would light a panel
    // on every prompt.
    if (/^\d{1,2}(;|$)/.test(rest)) return { signal: null, kitty: pos.kitty }
    const text = cleanText(rest)
    return { signal: text ? { source: 'osc9', state: 'wants-you', ask: text } : null, kitty: pos.kitty }
  }
  if (code === '777') {
    const parts = rest.split(';')
    if (parts[0] !== 'notify') return { signal: null, kitty: pos.kitty }
    const title = cleanText(parts[1] ?? '')
    const text = cleanText(parts.slice(2).join(';'))
    const ask = text || title
    return { signal: ask ? { source: 'osc777', state: 'wants-you', ask, ...(title && text ? { detail: title } : {}) } : null, kitty: pos.kitty }
  }
  if (code === '99') {
    const semi2 = rest.indexOf(';')
    const meta = semi2 === -1 ? rest : rest.slice(0, semi2)
    const payload = semi2 === -1 ? '' : rest.slice(semi2 + 1)
    const piece = decodeKitty(meta, payload)
    const more = /(^|:)d=0(:|$)/.test(meta)
    const isBody = /(^|:)p=body(:|$)/.test(meta)
    // The title's chunks and the body's are kept apart (a unit separator
    // between them) so each joins in the order it arrived and the title
    // still reads first (M704: two title chunks used to come out reversed).
    const [title = '', body = ''] = pos.kitty.split(KITTY_SPLIT)
    const nextTitle = isBody ? title : (title ? `${title} ${piece}` : piece)
    const nextBody = isBody ? (body ? `${body} ${piece}` : piece) : body
    const acc = nextBody === '' ? nextTitle : `${nextTitle}${KITTY_SPLIT}${nextBody}`
    if (more) return { signal: null, kitty: acc.slice(0, MAX_BODY) }
    const ask = cleanText([nextTitle, nextBody].filter(Boolean).join(' '))
    return { signal: ask ? { source: 'osc99', state: 'wants-you', ask } : null, kitty: '' }
  }
  if (code === '133') {
    if (rest.startsWith('A')) return { signal: { source: 'osc133', state: 'idle', detail: 'at the prompt' }, kitty: pos.kitty }
    if (rest.startsWith('C')) return { signal: { source: 'osc133', state: 'busy', detail: 'running a command' }, kitty: pos.kitty }
    return { signal: null, kitty: pos.kitty }
  }
  return { signal: null, kitty: pos.kitty }
}

/**
 * Scan one chunk of terminal output. Returns the new position, the signals
 * found in order, and whether the chunk had visible text (output after an
 * ask means the agent moved on).
 */
export function scanSignals(pos: Pos, chunk: string): { pos: Pos; signals: Signal[]; printed: boolean } {
  let { mode, body, kitty } = pos
  const signals: Signal[] = []
  let printed = false
  for (let i = 0; i < chunk.length; i++) {
    const c = chunk[i]
    switch (mode) {
      case 'text':
        if (c === ESC) mode = 'esc'
        else if (c > ' ' && c !== '\u007f') printed = true
        break
      case 'esc':
        if (c === ']') { mode = 'osc'; body = '' } else mode = 'text'
        break
      case 'osc':
        if (c === BEL) { const r = oscSignal(body, { mode, body, kitty }); kitty = r.kitty; if (r.signal) signals.push(r.signal); mode = 'text'; body = '' }
        else if (c === ESC) mode = 'osc-esc'
        else if (body.length < MAX_BODY) body += c
        break
      case 'osc-esc':
        if (c === '\\') { const r = oscSignal(body, { mode, body, kitty }); kitty = r.kitty; if (r.signal) signals.push(r.signal); mode = 'text'; body = '' }
        else { mode = c === ']' ? 'osc' : 'text'; body = '' }
        break
    }
  }
  return { pos: { mode, body, kitty }, signals, printed }
}

/** Claude Code's hook events (and any agent that sends the same through `tc agent signal`). */
export const HOOK_STATE: Record<string, AgentState> = {
  SessionStart: 'starting',
  UserPromptSubmit: 'busy',
  PreToolUse: 'busy',
  PostToolUse: 'busy',
  SubagentStop: 'busy',
  Notification: 'wants-you',
  Stop: 'idle',
  SessionEnd: 'exited'
}

export function hookSignal(event: string, message?: string): Signal | null {
  const state = HOOK_STATE[event]
  if (!state) return null
  const ask = state === 'wants-you' ? cleanText(message ?? '') || 'Waiting for you' : undefined
  return { source: 'hook', state, ...(ask ? { ask } : {}), detail: event }
}

export interface AgentLive { state: AgentState; ask?: string; source?: SignalSource; since: number }
export const FRESH = (now: number): AgentLive => ({ state: 'starting', since: now })

/**
 * Fold one observation into the agent's live state. Precedence is the point:
 * an ask holds until the agent prints something new or you type; a progress
 * signal cannot clear an ask; an exit ends everything.
 */
export function foldSignal(live: AgentLive, sig: Signal, now: number): AgentLive {
  if (live.state === 'exited') return live
  const to = (state: AgentState): AgentLive => (state === live.state && live.source === sig.source && live.ask === undefined ? live : { state, since: state === live.state ? live.since : now, source: sig.source })
  switch (sig.source) {
    case 'exit': return { state: 'exited', since: now, source: 'exit' }
    case 'input': return live.state === 'wants-you' ? { state: 'busy', since: now, source: 'input' } : live
    case 'output': return live.state === 'wants-you' || live.state === 'idle' || live.state === 'starting' ? { state: 'busy', since: now, source: 'output' } : live
    case 'osc9-progress': return live.state === 'wants-you' ? live : to(sig.state)
    default:
      if (sig.state === 'wants-you') return { state: 'wants-you', since: live.state === 'wants-you' && live.ask === sig.ask ? live.since : now, source: sig.source, ask: sig.ask }
      return to(sig.state)
  }
}

/** Drive a whole chunk: signals first, then printed text counts as output only if no ask came after it. */
export function foldChunk(live: AgentLive, pos: Pos, chunk: string, now: number): { live: AgentLive; pos: Pos } {
  const r = scanSignals(pos, chunk)
  let next = live
  if (r.printed && r.signals.length === 0) next = foldSignal(next, { source: 'output', state: 'busy' }, now)
  for (const s of r.signals) next = foldSignal(next, s, now)
  return { live: next, pos: r.pos }
}

/** How the deck says where a state came from, so an unfamiliar agent's state is never a mystery. */
export const SOURCE_WORDS: Record<SignalSource, string> = {
  osc9: 'its terminal notification (OSC 9)',
  'osc9-progress': 'its progress bar (OSC 9;4)',
  osc99: 'its kitty notification (OSC 99)',
  osc777: 'its notify code (OSC 777)',
  osc133: 'its prompt marks (OSC 133)',
  hook: 'its hooks',
  output: 'new output',
  input: 'your typing',
  exit: 'its exit'
}
