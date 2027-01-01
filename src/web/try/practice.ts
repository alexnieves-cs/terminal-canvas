import type { CanvasBridge, WatcherStateEvent, WorktreeListRow } from '@shared/ipc-contract'
import type { AgentSessionEvent, AgentSessionSnapshot, HandedBack, SendAnswer } from '@shared/agent-session'
import type { CanvasState } from '@shared/layout-schema'
import type { ReviewFile, ReviewResult } from '@shared/review'
import type { ReviewIdentity } from '@shared/review-identity'
import type { ContentBlock, TranscriptTurn } from '@shared/transcript'
import type { PersistedTeammate } from '@shared/teammates'
import type { PersistedWorkItem } from '@shared/work-items'
import { makeLeadMoves, openRoom, readPlan, type LeadPlan, type RepoChecks } from '@shared/lead'
import { newRoom, NO_CHANGE, ruleAccepts, saveRooms, type AgentRequest, type Room } from '@shared/rooms'
import { roomWords } from '@shared/accept-rules'
import { numbered } from '../demo-review'
import { goalFor, type Change, type Story } from './stories'

/**
 * M1004. A MAIN PROCESS FOR THE PRACTICE ROOM: agents that follow a script,
 * folders and git that are kept in memory, checks that end the way the story
 * says, and plans that are written already. Everything above the bridge is the
 * app's own: the lead's moves, the runner, the camera and the proof.
 *
 * An agent reads what it is told the way a real one does: by the words of the
 * order. The runner's rules decide what happens next, never this file.
 */

type Real = { [K in keyof CanvasBridge]?: Partial<CanvasBridge[K]> }
export interface PracticeOptions { home: string; now?: () => number; /** 1 is the pace a person can follow. A check goes faster. */ pace?: number; /** No rooms yet, as somebody who opens the app for the first time has it. */ empty?: boolean }

const MAIN = 'c0ffee0000000000000000000000000000000000'
const CHECKS: RepoChecks = { always: ['npm test'], more: [], notes: [], scripts: { test: 'vitest run' } }

/** What the text is, as 32 letters. Only has to differ when the text does. */
function hashOf(text: string): string {
  let out = ''
  for (let seed = 1; out.length < 32; seed += 1) {
    let h = 2166136261 ^ (seed * 16777619)
    for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
    out += (h >>> 0).toString(16).padStart(8, '0')
  }
  return out
}

interface Held extends Change { committed: boolean }
interface Lane {
  id: string; itemId: string; panelId: string; path: string; branch: string; createdAt: number
  head: string; commits: number; files: Map<string, Held>
  /** The story's fault: not looked for yet, shown by a test, or put right. */
  fault: 'unseen' | 'shown' | 'fixed'
  merged: boolean
  /** What each commit held, for the slider on the proof. */
  saved: Array<{ sha: string; at: number; files: Record<string, string> }>
}

/** A practice file is as long as the part of it that a change shows. */
const sideOf = (c: Change, without: '+' | '-'): string => c.lines.filter((l) => !l.startsWith('@@') && !l.startsWith(without)).map((l) => `${l.slice(1)}\n`).join('')
/** What an agent would type to get from one text to the other: the lines that differ and one beside them, so that it is found once. */
function editFor(was: string, is: string): { old_string: string; new_string: string } {
  const a = was.split('\n'), b = is.split('\n')
  let top = 0, end = 0
  while (top < Math.min(a.length, b.length) && a[top] === b[top]) top += 1
  while (end < Math.min(a.length, b.length) - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1
  for (let more = 0; ; more += 1) {
    const from = Math.max(0, top - more), to = Math.max(0, end - more), old = a.slice(from, a.length - to).join('\n')
    if ((old.trim() !== '' && was.split(old).length === 2) || (from === 0 && to === 0)) return { old_string: old, new_string: b.slice(from, b.length - to).join('\n') }
  }
}

const fileOf = (c: Held): ReviewFile => ({
  path: c.path, added: c.lines.filter((l) => l.startsWith('+')).length, removed: c.lines.filter((l) => l.startsWith('-')).length, binary: false, untracked: c.isNew === true && !c.committed
})
const contentOf = (files: readonly Held[]): string => (files.length === 0 ? NO_CHANGE : hashOf(files.map((f) => `${f.path}\n${f.lines.join('\n')}`).sort().join('\n\n')))

class Stopped extends Error {}

export function createPractice(options: PracticeOptions): { doors: Real; canvas(from: CanvasState): CanvasState } {
  const now = options.now ?? Date.now
  const pace = options.pace ?? 1
  const root = `${options.home}/recipes`
  const lanes = new Map<string, Lane>()
  const stories = new Map<string, Story>()
  let teammates: PersistedTeammate[] = []
  let rooms: Room[] = []
  let seq = 0
  const id = (word: string): string => `${word}-${(seq += 1)}`

  /* ── Git ───────────────────────────────────────────────────────────────── */

  const laneAt = (path: string): Lane | undefined => [...lanes.values()].find((l) => l.path === path)
  const loose = (l: Lane): Held[] => [...l.files.values()].filter((f) => !f.committed)
  const against = (l: Lane, base: string): Held[] => (base === 'HEAD' || (base === l.head && l.commits > 0) ? loose(l) : [...l.files.values()])
  const identity = (l: Lane, base: string): ReviewIdentity => ({ base: base === 'HEAD' ? l.head : base, content: contentOf(against(l, base)) })
  const write = (l: Lane, c: Change): void => { l.files.set(c.path, { ...c, committed: false }) }
  function commit(l: Lane, paths?: readonly string[]): boolean {
    const mine = loose(l).filter((f) => paths === undefined || paths.includes(f.path))
    if (mine.length === 0) return false
    for (const f of mine) f.committed = true
    l.commits += 1
    l.head = `${hashOf(`${l.path} ${l.commits} ${contentOf([...l.files.values()])}`)}00000000`
    l.saved.push({ sha: l.head, at: now(), files: Object.fromEntries(mine.map((f) => [f.path, sideOf(f, '-')])) })
    return true
  }
  function changes(l: Lane, base: string): ReviewResult {
    const files = against(l, base).map(fileOf)
    if (files.length === 0) return { kind: 'clean', root: l.path, identity: identity(l, base) }
    return { kind: 'changes', root: l.path, files, added: files.reduce((n, f) => n + f.added, 0), removed: files.reduce((n, f) => n + f.removed, 0), identity: identity(l, base) }
  }

  /* ── The agents ────────────────────────────────────────────────────────── */

  interface Agent { snap: AgentSessionSnapshot; turns: TranscriptTurn[]; queue: string[]; /** What it was doing when a person took it over. */ left?: string; stop?: () => void; answer?: (allow: boolean) => void; yours: boolean }
  const agents = new Map<string, Agent>()
  const listeners = new Set<(e: AgentSessionEvent) => void>()
  const emit = (e: AgentSessionEvent): void => { for (const l of [...listeners]) l(structuredClone(e)) }

  function putTurn(a: Agent, t: TranscriptTurn): void {
    const at = a.turns.findIndex((x) => x.id === t.id)
    if (at === -1) a.turns.push(t); else a.turns[at] = t
    emit({ id: a.snap.id, type: 'turn', turn: t })
  }
  function status(a: Agent, s: AgentSessionSnapshot['status']): void {
    a.snap.status = s
    emit({ id: a.snap.id, type: 'status', status: s })
  }

  /** One order, carried out. Everything it does can be stopped between two words. */
  async function work(a: Agent, text: string): Promise<void> {
    let stopped = false
    const wakes = new Set<() => void>()
    a.stop = () => { stopped = true; for (const w of [...wakes]) w() }
    const rest = (ms: number): Promise<void> => new Promise((yes, no) => {
      if (stopped) { no(new Stopped()); return }
      const done = (): void => { wakes.delete(done); clearTimeout(t); if (stopped) no(new Stopped()); else yes() }
      const t = setTimeout(done, ms * pace)
      wakes.add(done)
    })
    const say = async (words: string): Promise<void> => {
      const messageId = id('m')
      emit({ id: a.snap.id, type: 'message-start', messageId })
      emit({ id: a.snap.id, type: 'block-start', index: 0, block: { type: 'text', text: '' } })
      for (const part of words.match(/\S+\s*/g) ?? []) { emit({ id: a.snap.id, type: 'block-delta', index: 0, delta: 'text', text: part }); await rest(38) }
      putTurn(a, { id: messageId, role: 'assistant', at: now(), blocks: [{ type: 'text', text: words }] })
      await rest(420)
    }
    const use = async (name: string, input: Record<string, unknown>, result: string, ms: number, bad = false, /** What it did. Before its result is told, or an agent stopped right after that has said what it never did. */ does?: () => void): Promise<void> => {
      const messageId = id('m'), toolUseId = id('u')
      const block: ContentBlock = { type: 'tool_use', id: toolUseId, name, input }
      emit({ id: a.snap.id, type: 'message-start', messageId })
      emit({ id: a.snap.id, type: 'block-start', index: 0, block })
      putTurn(a, { id: messageId, role: 'assistant', at: now(), blocks: [block] })
      await rest(ms)
      does?.()
      putTurn(a, { id: id('r'), role: 'user', at: now(), blocks: [{ type: 'tool_result', toolUseId, content: result, isError: bad }] })
      await rest(260)
    }
    const allowed = async (tool: string, input: Record<string, unknown>, why: string): Promise<boolean> => {
      const requestId = id('ask')
      const heard = new Promise<boolean>((yes) => { a.answer = yes })
      const ask = { requestId, toolName: tool, input, description: why }
      a.snap.pending = [ask]
      emit({ id: a.snap.id, type: 'permission-request', ...ask })
      let yes: boolean | undefined
      void heard.then((v) => { yes = v })
      try { while (yes === undefined) await rest(250) } finally {
        a.answer = undefined
        a.snap.pending = []
        emit(yes === undefined ? { id: a.snap.id, type: 'permission-dropped', requestId } : { id: a.snap.id, type: 'permission-answered', requestId, allow: yes })
      }
      return yes === true
    }
    const change = async (l: Lane, c: Change): Promise<void> => {
      const had = l.files.get(c.path), is = sideOf(c, '-')
      if (c.isNew === true && had === undefined) await use('Write', { file_path: `${l.path}/${c.path}`, content: is }, `Wrote ${c.path}`, 2600, false, () => write(l, c))
      else await use('Edit', { file_path: `${l.path}/${c.path}`, ...editFor(had === undefined ? sideOf(c, '+') : sideOf(had, '-'), is) }, `Changed ${c.path}`, 2400, false, () => write(l, c))
    }
    const tests = (l: Lane): Promise<void> => {
      const bad = l.fault === 'shown'
      return use('Bash', { command: 'npm test' }, bad ? 'Tests  1 failed | 41 passed (42)' : `Tests  ${l.fault === 'fixed' ? 42 : 41} passed`, 2600, bad)
    }
    const look = async (l: Lane, paths: readonly string[]): Promise<void> => { for (const p of paths) await use('Read', { file_path: `${l.path}/${p}` }, `Read ${p}`, 1100) }
    const save = async (l: Lane, words: string): Promise<void> => { await use('Bash', { command: `git add -A && git commit -m "${words}"` }, words, 900); commit(l) }

    status(a, 'streaming')
    try {
      await rest(700)
      const l = laneAt(a.snap.cwd)
      const s = l === undefined ? undefined : stories.get(l.itemId)
      if (l === undefined || s === undefined) {
        await say('I am a practice agent. I follow a script, so I can only show how a room works.')
      } else if (text.startsWith('Another agent built this') || (text.startsWith('Your answer did not end') && text.includes('"held"')) || (text.startsWith('The files in this folder') && text.includes('"held"'))) {
        await use('Bash', { command: `git diff ${MAIN.slice(0, 7)}` }, `${l.files.size} files changed`, 1200)
        if (s.broken !== undefined && l.fault !== 'fixed') {
          // Shown already: this agent was stopped after it wrote the test, and is going on.
          if (l.fault === 'unseen') {
            await say(s.broken.tried)
            await change(l, s.broken.test)
            l.fault = 'shown'
          }
          await tests(l)
          await say(`It does not hold.\n\n${JSON.stringify({ verdict: 'broken', findings: [s.broken.finding] })}`)
        } else {
          await say('I will run it with nothing, with one, and with a great many.')
          await tests(l)
          await say(`It held each time.\n\n${JSON.stringify({ verdict: 'held', findings: [] })}`)
        }
      } else if (text.startsWith('Read this change cold') || text.includes('"clean"')) {
        await use('Bash', { command: `git diff ${MAIN.slice(0, 7)}` }, `${l.files.size} files changed`, 1200)
        await look(l, [...l.files.keys()].slice(0, 3))
        await say(`I have read all of it.\n\n${JSON.stringify({ verdict: 'clean', findings: [s.read] })}`)
      } else if (text.startsWith('The work in this folder has a problem')) {
        const asked = /sent it back:\n([\s\S]*?)\n\n/.exec(text)?.[1]
        if (l.fault === 'shown' && s.broken !== undefined) {
          await use('Read', { file_path: `${l.path}/${s.broken.test.path}` }, `Read ${s.broken.test.path}`, 1100)
          await tests(l)
          await change(l, s.broken.fix)
          l.fault = 'fixed'
          await tests(l)
          await save(l, 'Fix what the test found')
          await say(s.broken.fixed)
        } else if (asked === undefined && s.broken !== undefined) {
          // Stopped after the fix and before it was committed.
          await tests(l)
          await save(l, 'Fix what the test found')
          await say(s.broken.fixed)
        } else {
          await say('I will write that down.')
          await change(l, { path: 'docs/changes.md', isNew: true, lines: ['@@ -0,0 +1,3 @@', '+# Asked for after reading it', '+', ...(asked ?? 'What the last reader found').split('\n').map((x) => `+${x}`), `+Change ${l.commits + 1}`] })
          await tests(l)
          await save(l, 'What you asked for')
          await say('Done, and written down in docs/changes.md. A practice agent follows a script, so in the app this would be a real change.')
        }
      } else if (/^Handover .+\.$/.test(text.trimEnd().split('\n').pop() ?? '') || !a.turns.some((t) => t.role === 'assistant')) {
        await say(`I will start with ${s.looks[0]?.split('/').pop() ?? 'the code'}.`)
        await look(l, s.looks)
        for (const [i, c] of s.builds.entries()) {
          await change(l, c)
          if (i === 0 && s.asks !== undefined) {
            const yes = await allowed('Bash', { command: s.asks.command }, s.asks.why)
            if (yes) await use('Bash', { command: s.asks.command }, 'added 1 package', 1600)
            else await say('All right, I will do without it.')
          }
        }
        await tests(l)
        await save(l, s.title)
        await say(s.said)
      } else {
        await say('I have read that. A practice agent follows a script, so what it does next will not change. In the app this goes to a real agent.')
      }
      emit({ id: a.snap.id, type: 'result', ok: true, subtype: 'success', interrupted: false })
      a.snap.turns += 1
      a.left = undefined
    } catch (e) {
      if (!(e instanceof Stopped)) throw e
      a.left = text
      emit({ id: a.snap.id, type: 'result', ok: true, subtype: 'interrupted', interrupted: true })
    }
    a.stop = undefined
    status(a, 'ready')
    next(a)
  }

  function next(a: Agent): void {
    if (a.yours || a.stop !== undefined) return
    const text = a.queue.shift()
    if (text === undefined) return
    a.snap.queued = a.queue.length
    emit({ id: a.snap.id, type: 'dequeued', text })
    tell(a, text)
  }
  function tell(a: Agent, text: string): void {
    putTurn(a, { id: id('t'), role: 'user', at: now(), blocks: [{ type: 'text', text }] })
    void work(a, text)
  }
  async function send(panelId: string, text: string): Promise<SendAnswer> {
    const a = agents.get(panelId)
    if (a === undefined) return 'no-session'
    if (a.yours || a.stop !== undefined) {
      a.queue.push(text)
      a.snap.queued = a.queue.length
      emit({ id: panelId, type: 'queued', text, reason: a.yours ? 'with-you' : 'in-flight' })
      return 'queued'
    }
    tell(a, text)
    return 'sent'
  }

  /* ── Checks ────────────────────────────────────────────────────────────── */

  const runs = new Map<string, WatcherStateEvent & { cwd: string }>()
  const heard = new Set<(e: WatcherStateEvent) => void>()
  const tellRun = (r: WatcherStateEvent & { cwd: string }): void => { const { cwd: _cwd, ...e } = r; for (const h of [...heard]) h({ ...e }) }
  function run(watcherId: string): void {
    const r = runs.get(watcherId)
    if (r === undefined || r.status === 'running') return
    const l = laneAt(r.cwd)
    Object.assign(r, { status: 'running', startedAt: now(), endedAt: undefined, exitCode: undefined, tested: undefined, tail: '' })
    tellRun(r)
    setTimeout(() => {
      const bad = l?.fault === 'shown'
      Object.assign(r, { status: bad ? 'exited' : 'passed', exitCode: bad ? 1 : 0, endedAt: now(), tail: bad ? 'Tests  1 failed | 41 passed (42)' : 'Tests  42 passed (42)', ...(l === undefined ? {} : { tested: identity(l, l.head) }) })
      tellRun(r)
    }, 3200 * pace)
  }

  /* ── The plan ──────────────────────────────────────────────────────────── */

  const planFor = (goal: string): LeadPlan => {
    const g = goalFor(goal)
    const r = readPlan({ why: g.why, tasks: g.stories.map((s) => ({ id: s.id, title: s.title, detail: s.detail, done: s.done, after: s.after ?? [], checks: [] })) }, CHECKS)
    if (r.kind !== 'plan') throw new Error(r.reason)
    return r.plan
  }
  const goals = new Set<string>()
  /** The board's tasks carry the draft's id and the plan's; the goal says which story it is. */
  function storyOf(itemId: string): Story | undefined {
    const room = rooms.find((r) => r.plan.some((w) => w.itemId === itemId))
    const words = [...goals, ...(room === undefined ? [] : [room.goal])]
    for (const goal of words.reverse()) { const s = goalFor(goal).stories.find((x) => itemId.endsWith(`-${x.id}`)); if (s !== undefined) return s }
    return undefined
  }

  /* ── Two rooms that are already at work ────────────────────────────────── */

  const items: PersistedWorkItem[] = []
  for (const [i, seed] of [{ goal: 'Search should find a recipe by its ingredients', name: 'Better search', rule: 'go' as const }, { goal: 'Make the recipe photos load faster', name: 'Faster photos', rule: 'ask' as const }].slice(options.empty === true ? 2 : 0).entries()) {
    const at = now(), roomId = `practice-${i + 1}`
    const made = newRoom({ id: roomId, name: seed.name, goal: seed.goal, at })
    if (!made.ok) continue
    const all = [...rooms, { ...made.value, rule: seed.rule }]
    const opening = openRoom(all, planFor(seed.goal), { roomId, draftId: `seed${i + 1}`, words: seed.goal, folder: root, roster: teammates.map((t) => ({ teammateId: t.id, name: t.name, here: true })), limit: 0 })
    if (!opening.ok) throw new Error(opening.reason)
    const staffed = makeLeadMoves(all, opening.value.moves, at)
    if (!staffed.ok) throw new Error(staffed.reason)
    rooms = staffed.value
    teammates = [...teammates, ...opening.value.teammates]
    goals.add(seed.goal)
    for (const t of opening.value.tasks) items.push({ ...t, state: 'todo', createdAt: at, updatedAt: at })
  }

  const merge = (l: Lane): { sha: string; commits: number } => { l.merged = true; return { sha: l.head, commits: l.commits } }

  const doors: Real = {
    room: {
      async list() { return structuredClone(rooms) },
      async save(_workspaceId, save) {
        const answer = saveRooms(rooms, save)
        if (answer.kind === 'saved') rooms = answer.rooms
        return structuredClone(answer)
      }
    },
    lead: {
      async plan(req) {
        goals.delete(req.goal)
        goals.add(req.goal)
        await new Promise((r) => setTimeout(r, 3400 * pace))
        return { kind: 'plan', plan: planFor(req.goal) }
      },
      // Nobody here can think, and a made-up answer would look like a real one. What the record answers, the window answers by itself.
      async answer() {
        await new Promise((r) => setTimeout(r, 900 * pace))
        return { kind: 'judged', say: [], missing: 'Ask “Who is stuck?”, “What changed today?” or “What is waiting for me?”. The agents here follow a script, so nobody can think this one over.' }
      }
    },
    teammate: {
      async list() { return structuredClone(teammates) },
      async save(t) {
        teammates = [...teammates.filter((x) => x.id !== t.id), structuredClone(t)]
        return { teammate: structuredClone(t) }
      },
      async choosePlace() { return root }
    },
    git: {
      async root() { return root },
      async status(at) {
        const l = laneAt(at)
        return { kind: 'status', root: at, repository: root, branch: l?.branch ?? 'main', upstream: null }
      }
    },
    setup: {
      async read() { return { kind: 'not-a-repo' } },
      async preflight(req) { return { tools: Object.fromEntries(req.tools.map((t) => [t, true])), ports: null } }
    },
    board: {
      async lane(req) {
        const had = [...lanes.values()].find((l) => l.itemId === req.itemId)
        if (had !== undefined) return { kind: 'lane', path: had.path, worktreeId: had.id, branch: had.branch, root }
        const s = storyOf(req.itemId)
        if (s === undefined) return { kind: 'refused', reason: 'a practice agent has no script for this task' }
        stories.set(req.itemId, s)
        const n = lanes.size + 1
        const l: Lane = { id: `lane-${n}`, itemId: req.itemId, panelId: req.chatPanelId, path: `${options.home}/.worktrees/recipes-${s.id}-${n}`, branch: `room/${s.id}-${n}`, createdAt: now(), head: MAIN, commits: 0, files: new Map(), fault: 'unseen', merged: false, saved: [] }
        lanes.set(l.id, l)
        return { kind: 'lane', path: l.path, worktreeId: l.id, branch: l.branch, root }
      },
      async laneStatus(req) {
        const l = laneAt(req.path)
        return l === undefined ? { kind: 'unreadable', detail: 'That folder is gone' } : { kind: 'lane', base: 'main', ahead: l.commits, behind: 0, head: l.head }
      }
    },
    worktree: {
      async list() { return [...lanes.values()].map((l): WorktreeListRow => ({ id: l.id, branch: l.branch, path: l.path, root, createdAt: l.createdAt, panelId: l.panelId, attached: true })) }
    },
    review: {
      async across() {
        return { kind: 'across', root, sections: [...lanes.values()].map((l) => ({ path: l.path, branch: l.branch, label: l.branch, panelId: l.panelId, base: MAIN, result: changes(l, MAIN) })) }
      },
      async at(req) { const l = laneAt(req.repoRoot); return l === undefined ? { kind: 'clean', root: req.repoRoot } : changes(l, req.baselineSha) },
      async identity(req) { const l = laneAt(req.root); return l === undefined ? null : identity(l, req.base) },
      async diff(req) {
        const f = laneAt(req.repoRoot)?.files.get(req.path)
        return f === undefined ? { kind: 'unavailable' } : { kind: 'diff', lines: numbered(f.lines), truncated: 0 }
      },
      async commit(req) {
        const l = laneAt(req.root)
        if (l === undefined) return { kind: 'refused', detail: 'That folder is gone' }
        return commit(l, req.paths) ? { kind: 'committed', sha: l.head } : { kind: 'nothing-to-commit' }
      }
    },
    lane: {
      async merge(req) {
        const l = laneAt(req.lane)
        if (l === undefined || l.merged) return { kind: 'refused', reason: 'There is nothing here to merge.' }
        if (req.expectHead !== undefined && req.expectHead !== l.head) return { kind: 'moved' }
        const plan = { branch: l.branch, into: 'main', commits: Math.max(1, l.commits) }
        if (req.dryRun === true) return { kind: 'ready', ...plan, head: l.head, root, intoHead: MAIN, ...(loose(l).length > 0 ? { uncommitted: true as const } : {}) }
        return { kind: 'merged', ...plan, sha: merge(l).sha }
      },
      async history(req) {
        const l = [...lanes.values()].find((x) => x.path === req.lane || (req.merged !== undefined && x.head === req.merged))
        if (l === undefined) return { kind: 'gone', reason: 'The practice room is new each time it opens, and this was made in an earlier one.' }
        const blobs: Record<string, { text: string }> = {}
        const blob = (text: string): string => { const k = hashOf(text); blobs[k] = { text }; return k }
        const read = l.saved.filter((c) => c.at <= (req.read ?? Infinity))
        // The commits of git are in whole seconds and are read as the end of theirs. These know better.
        const commits = [...read.map((c) => ({ sha: c.sha, at: c.at - 999, files: Object.fromEntries(Object.entries(c.files).map(([p, t]) => [p, blob(t)])) })),
          ...(l.merged || loose(l).length === 0 ? [] : [{ sha: 'now', at: now(), now: true as const, files: Object.fromEntries(loose(l).map((f) => [f.path, blob(sideOf(f, '-'))])) }])]
        return { kind: 'read', base: MAIN, tip: l.head, squashed: false, folders: [l.path], files: Object.fromEntries([...l.files.values()].map((f) => [f.path, f.isNew === true ? null : blob(sideOf(f, '+'))])), apart: [], commits, blobs }
      },
      // Nobody else works here: the branch it goes into never moves on by itself, and nothing clashes.
      update: async () => ({ kind: 'current', into: 'main' }),
      clashes: async () => ({ open: false, marked: [] })
    },
    rules: {
      // In short: the app also reads the lane's own check and its changes again before it merges.
      async consider({ itemId, receipt }) {
        const room = rooms.find((r) => r.plan.some((w) => w.itemId === itemId)), l = [...lanes.values()].find((x) => x.itemId === itemId)
        if (room === undefined || l === undefined || room.rule === 'ask') return { kind: 'none' }
        const did: AgentRequest[] = [...agents.values()].filter((a) => a.snap.cwd === l.path).flatMap((a) => a.turns.flatMap((t) => t.blocks.flatMap((b) => (b.type === 'tool_use' ? [{ tool: b.name, input: b.input }] : []))))
        const answer = ruleAccepts(room, itemId, did)
        if (!answer.ok) return { kind: 'waiting', ruleId: `room:${room.id}`, reason: answer.reason }
        const grant = { id: room.id, name: room.name, ...answer.value }
        const { sha } = merge(l)
        return { kind: 'accepted', into: 'main', sha, use: { id: id('use'), ruleId: `room:${room.id}`, words: roomWords(grant), itemId, title: stories.get(itemId)?.title ?? '', root, into: 'main', at: now(), files: [...l.files.keys()], receipt, room: grant, sha } }
      }
    },
    watcher: {
      async create(req) {
        if (!runs.has(req.id)) runs.set(req.id, { id: req.id, cwd: req.cwd, status: 'not-started', tail: '', pending: false })
        return { ok: true }
      },
      async run(watcherId) { run(watcherId) },
      async stop() { /* a practice check ends by itself in a moment */ },
      async dispose(watcherId) { runs.delete(watcherId) },
      async list() { return [...runs.values()].map(({ cwd: _cwd, ...e }) => ({ ...e })) },
      onState(listener) { heard.add(listener); return () => { heard.delete(listener) } }
    },
    agentSession: {
      async create(spec) {
        const had = agents.get(spec.id)
        if (had !== undefined) return { kind: 'created', snapshot: structuredClone(had.snap) }
        const snap: AgentSessionSnapshot = { id: spec.id, backend: spec.backend ?? 'claude', cwd: spec.cwd, status: 'ready', sessionId: spec.sessionId ?? id('session'), model: 'practice', turns: 0, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, pending: [], queued: 0, counters: { ignored: 0, unknown: 0, malformed: 0 } }
        agents.set(spec.id, { snap, turns: [], queue: [], yours: false })
        return { kind: 'created', snapshot: structuredClone(snap) }
      },
      send,
      async sendCorrection(panelId, text) { return { answer: await send(panelId, text), interrupted: false } },
      async interrupt(panelId) { const a = agents.get(panelId); if (a?.stop === undefined) return false; a.stop(); return true },
      async terminate(panelId) { const a = agents.get(panelId); if (a?.stop === undefined) return false; a.stop(); return true },
      async cancelQueued(panelId) {
        const a = agents.get(panelId), count = a?.queue.splice(0).length ?? 0
        if (a !== undefined && count > 0) { a.snap.queued = 0; emit({ id: panelId, type: 'queue-dropped', count }) }
        return count
      },
      async takeOver(panelId) {
        const a = agents.get(panelId)
        if (a === undefined) return null
        a.yours = true
        a.stop?.()
        a.snap.withYou = { since: now(), state: 'yours' }
        emit({ id: panelId, type: 'with-you', withYou: a.snap.withYou })
        return a.snap.withYou
      },
      async handBack(panelId): Promise<HandedBack | null> {
        const a = agents.get(panelId)
        if (a?.snap.withYou === undefined) return null
        a.yours = false
        delete a.snap.withYou
        emit({ id: panelId, type: 'with-you', withYou: null })
        const left = a.left, waited = a.queue.length
        if (a.stop === undefined && left !== undefined) { a.left = undefined; void work(a, left) } else next(a)
        return { changed: [], told: left !== undefined, waited }
      },
      async answer(req) {
        const a = agents.get(req.id)
        if (a?.answer === undefined || !a.snap.pending.some((p) => p.requestId === req.requestId)) return false
        a.answer(req.answer.allow)
        return true
      },
      async list() { return [...agents.values()].map((a) => structuredClone(a.snap)) },
      async transcript(panelId) { const a = agents.get(panelId); return { turns: structuredClone(a?.turns ?? []), snapshot: a === undefined ? null : structuredClone(a.snap) } },
      async grants() { return [] },
      async dispose({ id: panelId }) { agents.get(panelId)?.stop?.(); agents.delete(panelId) },
      onEvent(listener) { listeners.add(listener); return () => { listeners.delete(listener) } }
    }
  }

  return { doors, canvas: (from) => ({ ...from, workItems: [...(from.workItems ?? []), ...items] }) }
}
