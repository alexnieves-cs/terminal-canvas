import { roomWaitingOf } from '@renderer/rules/ask-room'
import { getChat, touchChat } from '@renderer/chat/chat-store'
import { busyWith, handoverState, ownWork, sameName, tidy, type AgentRequest, type Room, type RoomFacts } from '@shared/rooms'
import type { DirResult } from '@shared/fs-tree'
import { insideDirectory } from '@shared/work-scope'
import { handsOn } from '../screen/hands'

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

/** The folder of each task's work, as the runner last saw it. Null: it has none. */
const copies = new Map<string, string | null>()
/** True when that is news. */
export function noteLane(itemId: string, path: string | null): boolean { const news = copies.get(itemId) !== path; copies.set(itemId, path); return news }

/**
 * Its own copy: the folder of the work in its hands, and only while the room's runner would answer for it. Saying the
 * rule has it when nobody does would leave the agent waiting with nothing on the screen.
 */
function ownCopy(room: Room, agentId: string, panelId: string, cwd: string | undefined, held: (panelId: string) => boolean): { itemId: string; cwd: string } | null {
  const itemId = busyWith(room, agentId)
  if (itemId === undefined || cwd === undefined || room.reviewed === false || room.stopped !== undefined || !room.plan.some((w) => w.itemId === itemId) || held(panelId)) return null
  const copy = copies.get(itemId)
  return copy === null || (copy !== undefined && !insideDirectory(copy, cwd)) ? null : { itemId, cwd }
}

/**
 * Whether its shell may stand in another folder than the one it began in, where no name means what it says. A
 * command that first goes back to its own copy is sure of its place whatever came before.
 */
function astray(turns: ReturnType<typeof getChat>['turns'], input: Record<string, unknown>, folder: string): boolean {
  const { command } = input
  // A tool that names whole paths does not care where the shell stands.
  const said = ['file_path', 'notebook_path', 'path'].flatMap((k) => (typeof input[k] === 'string' ? [input[k] as string] : []))
  if (typeof command !== 'string' && said.length > 0 && said.every((p) => p.startsWith('/'))) return false
  const home = (c: string): boolean => [folder, `'${folder}'`, `"${folder}"`].some((p) => c.startsWith(`cd ${p} &&`) || c.startsWith(`cd ${p}\n`))
  if (typeof command === 'string' && home(command.trim())) return false
  const before = turns.flatMap((t) => t.blocks.flatMap((b) => (b.type === 'tool_use' && typeof b.input['command'] === 'string' ? [b.input['command']] : [])))
  // The newest of the same words is this request itself.
  const self = typeof command === 'string' ? before.lastIndexOf(command) : -1
  // What would go through as reading or editing its own copy has not moved, whatever words it looks for or writes. The
  // task's checks are left out of that: one of them can change folder.
  return before.some((c, i) => i !== self && ownWork('Bash', { command: c }, folder) === null && /\b(cd|chdir|pushd|popd|source|eval)\b|(^|[;&|\n])\s*\.\s/.test((home(c.trim()) ? c.trim().slice(folder.length + 3) : c).replace(/["'\\]/g, '')))
}

/** Whether a name fits a pattern of `*` and `?`. One letter can be several here, so `?` is as wide as `*`. */
const fits = (pattern: string, name: string): boolean => new RegExp(`^${sameName(pattern).replace(/[.+^$()|\\\]]/g, '\\$&').replace(/[*?]+/g, '.*')}$`, 'is').test(sameName(name))

/**
 * Whether none of these goes through a link, which can lead out of the folder whatever its name says. A listing that
 * could not be read, or left names out, is not a yes.
 */
export async function noLink(folder: string, places: readonly string[], list: (path: string) => Promise<DirResult>): Promise<boolean> {
  const root = tidy(folder).replace(/(.)\/+$/, '$1'), seen = new Map<string, Promise<DirResult>>()
  const at = (path: string): Promise<DirResult> => { const had = seen.get(path) ?? list(path); seen.set(path, had); return had }
  for (const said of places) {
    const place = tidy(said)
    if (place.startsWith('/') && !insideDirectory(root, place)) return false
    const within = place.startsWith('/') ? place.slice(root.length) : place
    let dir = root
    for (const part of within.split('/').filter((p) => p !== '' && p !== '.')) {
      const here = await at(dir)
      // Nothing is there yet, or it is a file and the rest was never a path.
      if (here.kind === 'gone' || here.kind === 'not-a-directory') break
      if (here.kind !== 'ok') return false
      // A pattern stands for whatever fits it, and one with many stars, which is slow to try, for everything there.
      const like = /[[{]|([*?][^*?]+){3}/.test(part) ? here.entries : /[*?]/.test(part) ? here.entries.filter((e) => fits(part, e.name)) : here.entries.filter((e) => sameName(e.name) === sameName(part))
      if (like.some((e) => e.kind === 'symlink')) return false
      if (like.length === 0 || /[*?[{]/.test(part)) {
        if (here.truncated > 0) return false
        // `app/[id]` is a pattern, and it may be a folder's name as well.
        if (!here.entries.some((e) => sameName(e.name) === sameName(part))) break
      }
      dir = `${dir}/${part}`
    }
  }
  return true
}

/** Requests that looked harmless and name a link to somewhere else. Only the disk can say so, and that takes a moment. */
const linked = new Set<string>()
/** Nothing in the conversation changes with it, so everybody who reads that conversation is told: the room, the floor, the lead. */
export function leaveToYou(panelId: string, requestId: string): void { linked.add(`${panelId}/${requestId}`); touchChat(panelId) }

/** Main counts more as not recorded than can be seen from here, and its word goes: what it leaves to you waits for you. */
export function roomFacts(room: Room, chatOf: typeof getChat = getChat, checksOf: (itemId: string) => readonly string[] = (id) => named.get(id) ?? [], held: (panelId: string) => boolean = (id) => handsOn(id) !== null): RoomFacts {
  const requests: (RoomFacts['requests'][number])[] = []
  const questions: { id: string; agentId: string }[] = []
  for (const seat of room.team) {
    if (seat.lentTo !== undefined || seat.panelId === undefined) continue
    const snap = chatOf(seat.panelId).snapshot
    const copy = ownCopy(room, seat.agentId, seat.panelId, snap?.cwd, held)
    for (const p of snap?.pending ?? []) {
      if (isQuestion(p.toolName)) questions.push({ id: p.requestId, agentId: seat.agentId })
      else {
        const r = asRequest(p.toolName, p.input, snap?.cwd), own = copy === null || astray(chatOf(seat.panelId).turns, p.input, copy.cwd) ? null : ownWork(p.toolName, p.input, copy.cwd, checksOf(copy.itemId))
        requests.push({ id: p.requestId, agentId: seat.agentId, ...r, ...(linked.has(`${seat.panelId}/${p.requestId}`) ? { outside: true as const } : copy === null ? { alone: true as const } : own === null ? {} : { own: own.what }) })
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
