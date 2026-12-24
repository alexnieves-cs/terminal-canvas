import { useSyncExternalStore } from 'react'
import { roomWaitingOf } from '@renderer/rules/ask-room'
import { getChat } from '@renderer/chat/chat-store'
import { busyWith, handoverState, ownWork, type AgentRequest, type Room, type RoomFacts } from '@shared/rooms'
import type { DirResult } from '@shared/fs-tree'
import { insideDirectory } from '@shared/work-scope'

/**
 * M1110. What `@shared/rooms` has to be told about the world to say what waits
 * for you: read from the conversations, in one place, so the runner, the room,
 * the floor and whoever lands finished work can never count differently.
 */

/** Asked of the person, whatever the rule: these ARE questions. */
export const isQuestion = (tool: string): boolean => tool === 'AskUserQuestion' || tool === 'ExitPlanMode'

/** What an agent writes or says, not where. Everything else it gives a tool may be a place, whatever the tool calls it. */
const WORDS = new Set(['content', 'new_string', 'old_string', 'new_str', 'old_str', 'new_source', 'text', 'body', 'message', 'title', 'description', 'prompt', 'query', 'question', 'url', 'todos', 'command', 'cmd', 'script'])
/** Tools whose `pattern` is words to look for, not files. */
const LOOKS_FOR_WORDS = new Set(['Grep', 'grep', 'search'])
/** Tools that change a file, and so must say which. */
const EDITS = /^(edit|write|multiedit|notebookedit|apply_patch|patch|fileChange)$/i

const elsewhere = (p: string, folder: string): boolean => {
  if (/^(~|file:|[A-Za-z]:[\\/]|\\\\)/.test(p) || p.split(/[\\/]/).includes('..')) return true
  return p.startsWith('/') && !insideDirectory(folder, p)
}

/** Whether it names a place outside this folder. An edit that names none is asked about: nobody can say it is inside. */
export function reachesOutside(input: Record<string, unknown>, folder: string, tool = ''): boolean {
  const places: string[] = []
  const walk = (v: unknown, key: string): void => {
    if (WORDS.has(key) || (key === 'pattern' && LOOKS_FOR_WORDS.has(tool))) return
    if (typeof v === 'string') { if (v !== '') places.push(v) }
    else if (Array.isArray(v)) for (const x of v) walk(x, key)
    else if (typeof v === 'object' && v !== null) for (const [k, x] of Object.entries(v)) walk(x, k)
  }
  walk(input, '')
  return places.some((p) => elsewhere(p, folder)) || (EDITS.test(tool) && places.length === 0)
}

/**
 * A command that sends the work somewhere, or lands it. The runner tells every agent not to; the rule must not say
 * yes to it either. Every use of the GitHub and GitLab tools counts: which of them only read is not worth a mistake.
 */
const SENDS = [/\bgit\b[^\n;&|]*\s(push|merge|send-email|request-pull)(?![\w-])/, /(^|[\s;&|(/])(gh|glab|hub)(\s|$)/, /\b(npm|npx|pnpm|yarn|bun|cargo|gem|twine|poetry)\b[^\n;&|]*\s(publish|upload)(?![\w-])/]
export function sendsAway(input: Record<string, unknown>): boolean {
  const c = input['command'] ?? input['cmd'] ?? input['script']
  // As the shell reads it: a quote inside a word, or a line that goes on, changes nothing.
  // What a commit says about itself is not a command, unless the shell runs something inside it.
  const words = (typeof c === 'string' ? c : Array.isArray(c) ? c.join(' ') : '').replace(/(\s-[a-z]*m|\s--message)[\s=]*('[^']*'|"[^"$`\\]*")/g, '$1 x').replace(/\\\n/g, ' ').replace(/["'\\]/g, '')
  return SENDS.some((re) => re.test(words))
}

const asRequest = (tool: string, input: Record<string, unknown>, folder: string | undefined): AgentRequest => ({ tool, input, ...(folder === undefined || reachesOutside(input, folder, tool) || sendsAway(input) ? { outside: true as const } : {}) })

/** The checks each task names, as the runner last saw them. A task it has not seen names none, so its checks are asked about. */
const named = new Map<string, readonly string[]>()
export function noteChecks(items: readonly { id: string; checks?: readonly string[] }[]): void { named.clear(); for (const i of items) named.set(i.id, i.checks ?? []) }

/** Whether a name fits a pattern of `*` and `?`. */
const fits = (pattern: string, name: string): boolean => new RegExp(`^${pattern.replace(/[.+^$()|\\\]]/g, '\\$&').replace(/\*+/g, '.*').replace(/\?/g, '.')}$`, 'i').test(name)

/**
 * Whether none of these goes through a link, which can lead out of the folder whatever its name says. A listing that
 * could not be read, or left names out, is not a yes.
 */
export async function noLink(folder: string, places: readonly string[], list: (path: string) => Promise<DirResult>): Promise<boolean> {
  const root = folder.replace(/(.)\/+$/, '$1'), seen = new Map<string, Promise<DirResult>>()
  const at = (path: string): Promise<DirResult> => { const had = seen.get(path) ?? list(path); seen.set(path, had); return had }
  for (const place of places) {
    const within = place.startsWith('/') ? place.slice(root.length) : place
    let dir = root
    for (const part of within.split('/').filter((p) => p !== '' && p !== '.')) {
      const here = await at(dir)
      // Nothing is there yet, or it is a file and the rest was never a path.
      if (here.kind === 'gone' || here.kind === 'not-a-directory') break
      if (here.kind !== 'ok') return false
      // A pattern stands for whatever fits it, and one with many stars, which is slow to try, for everything there.
      const like = /[[{]|(\*[^*]+){3}/.test(part) ? here.entries : /[*?]/.test(part) ? here.entries.filter((e) => fits(part, e.name)) : here.entries.filter((e) => e.name.toLowerCase() === part.toLowerCase())
      if (like.some((e) => e.kind === 'symlink')) return false
      if (like.length === 0) { if (here.truncated > 0) return false; break }
      if (/[*?[{]/.test(part)) { if (here.truncated > 0) return false; break }
      dir = `${dir}/${part}`
    }
  }
  return true
}

/** Requests that looked harmless and name a link to somewhere else. Only the disk can say so, and that takes a moment. */
const linked = new Set<string>()
let moves = 0
const listeners = new Set<() => void>()
const leaves = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export function leaveToYou(panelId: string, requestId: string): void { linked.add(`${panelId}/${requestId}`); moves += 1; for (const l of [...listeners]) l() }
/** Moves when a request turned out to be yours after all: nothing in the conversation does. */
export const useLeftToYou = (): number => useSyncExternalStore(leaves, () => moves)

/** Main counts more as not recorded than can be seen from here, and its word goes: what it leaves to you waits for you. */
export function roomFacts(room: Room, chatOf: typeof getChat = getChat, checksOf: (itemId: string) => readonly string[] = (id) => named.get(id) ?? []): RoomFacts {
  const requests: (RoomFacts['requests'][number])[] = []
  const questions: { id: string; agentId: string }[] = []
  for (const seat of room.team) {
    if (seat.lentTo !== undefined || seat.panelId === undefined) continue
    const snap = chatOf(seat.panelId).snapshot
    // Its own copy is the one its work is in. With no work in its hands it has none, wherever it sits.
    const on = busyWith(room, seat.agentId)
    for (const p of snap?.pending ?? []) {
      if (isQuestion(p.toolName)) questions.push({ id: p.requestId, agentId: seat.agentId })
      else {
        const r = asRequest(p.toolName, p.input, snap?.cwd), own = on === undefined || snap?.cwd === undefined ? null : ownWork(p.toolName, p.input, snap.cwd, checksOf(on))
        requests.push({ id: p.requestId, agentId: seat.agentId, ...r, ...(linked.has(`${seat.panelId}/${p.requestId}`) ? { outside: true as const } : own === null ? {} : { own: own.what }) })
      }
    }
  }
  return { requests, questions, requestsOf: (itemId) => roomWaitingOf(itemId)?.yours === true ? null : requestsOf(room, itemId, chatOf) }
}

/**
 * Everything the agents asked for or ran while they made it. Null when one of
 * those conversations is not here to be read: not recorded is not "nothing".
 */
function requestsOf(room: Room, itemId: string, chatOf: typeof getChat): AgentRequest[] | null {
  const h = room.handovers.find((x) => x.itemId === itemId)
  if (h === undefined) return null
  const s = handoverState(h)
  const seen = new Map<string, number>(), known = new Set<string>()
  for (const e of h.events) {
    // Where it was when it said something. An `assigned` still names the panel it came from.
    if (!('agent' in e) || e.agent === undefined || e.panelId === undefined || e.kind === 'assigned') continue
    seen.set(e.panelId, Math.min(seen.get(e.panelId) ?? Infinity, h.events[0]?.at ?? e.at))
    known.add(e.agent)
  }
  if (known.size === 0 || [...s.builders, ...s.breakers, ...s.readers].some((a) => !known.has(a))) return null
  const out: AgentRequest[] = []
  for (const [panelId, since] of seen) {
    const chat = chatOf(panelId)
    if (chat.snapshot === null || chat.turns.length === 0) return null
    for (const t of chat.turns) if (t.role === 'assistant' && t.at >= since) for (const b of t.blocks) if (b.type === 'tool_use') out.push(asRequest(b.name, b.input, chat.snapshot.cwd))
  }
  return out
}
