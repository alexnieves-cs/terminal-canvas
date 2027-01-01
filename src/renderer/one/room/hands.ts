import type { MutableRefObject } from 'react'
import { getChat, isAnswered, markAnswered, touchChat, unmarkAnswered } from '@renderer/chat/chat-store'
import { isChatPanel } from '@renderer/panels/panels'
import { adoptedRunId, permissionRecordTitle, recordOrchEvent } from '@renderer/orchestration/orch-record'
import { toolArgument } from '@renderer/chat/chat-model'
import { sendRefusalSentence } from '@shared/agent-session'
import { checksFromWatchers, type WatcherCheckInput } from '@shared/check-evidence'
import { answerRequest, busyWith, ownWork, ROOM_PROMPT } from '@shared/rooms'
import { watcherArgv } from '@shared/task-flow'
import { BACKENDS, backendOf } from '@shared/agent-backends'
import { startOn } from '@shared/agent-engine'
import { roomWaitingOf } from '@renderer/rules/ask-room'
import { ANOTHER_WORKSPACE } from '@renderer/canvas/same-workspace'
import type { OneEngine } from '../contract'
import { readyIn } from '../agents/keep-ready'
import { handsOn } from '../screen/hands'
import { leaveToYou, noLink, noteChecks, noteLane, roomFacts } from './facts'
import { still } from './still'
import type { CheckRun, Hands, Lane, Loose } from './run'

/**
 * M1110. The runner's hands in the app: the canvas's own verbs, and main's
 * doors for git and for a run of a check. Nothing here starts, writes or
 * decides by a way of its own.
 *
 * The canvas shows one workspace at a time and these act on it, so every verb
 * first asks whether it is still the workspace the runner was made for.
 */
export function handsOf(live: MutableRefObject<OneEngine>, workspaceId: string, rooms: OneEngine['rooms']): Hands {
  const engine = (): OneEngine => {
    if (live.current.workspaceId !== workspaceId) throw new Error('another workspace is open')
    return live.current
  }
  /** Where each lane began. It moves only when another branch is brought in, and asking reads every lane there is. */
  const bases = new Map<string, string>()

  async function lane(itemId: string, again?: true): Promise<Lane | null> {
    // While nobody can say where its work is, nothing is answered for it, so what it asks is yours to see.
    try { const l = await laneOf(itemId, again); note(itemId, l?.path ?? null); return l } catch (e) { note(itemId, null); throw e }
  }

  /** Whoever counts what waits read the conversation before this was known. */
  function note(itemId: string, path: string | null): void {
    if (!noteLane(itemId, path)) return
    for (const r of rooms.get() ?? []) for (const s of r.team) if (s.panelId !== undefined && busyWith(r, s.agentId) === itemId) touchChat(s.panelId)
  }

  async function laneOf(itemId: string, again?: true): Promise<Lane | null> {
    const item = engine().workItemsRef.current.find((i) => i.id === itemId)
    if (item?.worktreeId === undefined) return null
    const row = (await window.canvas.worktree.list()).find((w) => w.id === item.worktreeId)
    if (row === undefined) return null
    let base = again === true ? undefined : bases.get(row.id)
    if (base === undefined) {
      const all = await window.canvas.review.across(row.root)
      if (all.kind !== 'across') throw new Error(all.kind === 'git-missing' ? 'git is not installed' : all.detail)
      const section = all.sections.find((s) => s.panelId === row.panelId && s.path === row.path)
      if (section?.base === undefined) throw new Error(section?.note ?? 'git could not say where its folder began')
      base = section.base
      bases.set(row.id, base)
    }
    return { path: row.path, root: row.root, base }
  }

  /**
   * The repository a task nobody has started belongs in. A room has no folder
   * of its own: it is where the rest of the room's work is, or the agent's one place.
   */
  async function rootFor(itemId: string, teammateId: string): Promise<string | null> {
    const plan = rooms.get()?.find((r) => r.plan.some((w) => w.itemId === itemId))?.plan ?? []
    const lanes = new Set(engine().workItemsRef.current.filter((i) => plan.some((w) => w.itemId === i.id)).flatMap((i) => i.worktreeId ?? []))
    const roots = lanes.size === 0 ? [] : [...new Set((await window.canvas.worktree.list()).filter((w) => lanes.has(w.id)).map((w) => w.root))]
    if (roots.length === 1) return roots[0] as string
    const places = (engine().teammates ?? []).find((t) => t.id === teammateId)?.places ?? []
    return places.length === 1 ? places[0] as string : null
  }

  /** Staged but never committed: new all the same. */
  async function added(l: Lane, path: string): Promise<boolean> {
    const d = await window.canvas.review.diff({ repoRoot: l.path, baselineSha: 'HEAD', path, untracked: false })
    return d.kind === 'diff' && d.lines.some((x) => x.kind === 'meta' && x.text.startsWith('new file mode'))
  }

  /** What is not committed, and the paths to name to git: a rename is both of its names. */
  async function loose(l: Lane): Promise<Loose[]> {
    const r = await window.canvas.review.at({ subjectId: '', repoRoot: l.path, baselineSha: 'HEAD', label: '' })
    if (r.kind === 'clean') return []
    if (r.kind !== 'changes' && r.kind !== 'shared') throw new Error('git could not read the folder')
    return (await Promise.all(r.files.map(async (f): Promise<Loose[]> => [...(f.renamedFrom === undefined ? [] : [{ path: f.renamedFrom, isNew: false }]), { path: f.path, isNew: f.untracked || (f.renamedFrom === undefined && f.removed === 0 && await added(l, f.path)) }]))).flat()
  }

  /** Only in the folder itself: the same words in a package inside it are another check. */
  const watchers = (itemId: string, l: Lane): readonly { id: string; cwd: string; command: string; args: readonly string[] }[] => (engine().taskContextFor(itemId)?.watchers ?? []).filter((w) => w.cwd.replace(/(.)\/+$/, '$1') === l.path)

  const engines = readyIn(live)

  /** Not a failure of the work's: this runner is on its way out, and the next one starts it where it belongs. */
  const unlessMoved = (reason: string): string => { if (reason === ANOTHER_WORKSPACE) throw new Error(reason); return reason }

  return {
    ready: (id, item, s) => engines.ready(id, item, s),
    full: (id, item, since) => engines.full(id, item, since),
    now: () => Date.now(),
    rooms,
    item: (id) => engine().workItemsRef.current.find((i) => i.id === id),
    mate: (id) => (engine().teammates ?? []).find((t) => t.id === id)?.name,
    facts: (room) => { noteChecks(engine().workItemsRef.current); return roomFacts(room) },
    still,
    lane,
    chats: () => engine().panelsRef.current.filter(isChatPanel).map((p) => ({ panelId: p.rect.id, cwd: p.chat.cwd, ...(p.chat.teammateId === undefined ? {} : { teammateId: p.chat.teammateId }) })),
    chat: getChat,
    held: (panelId) => handsOn(panelId) !== null,
    async start(itemId, teammateId, note) {
      const root = await rootFor(itemId, teammateId)
      if (root === null) return { ok: false, reason: 'it is not clear which repository this is for. Give the agent one folder to work in, then try again' }
      const r = await engine().paletteActions.startWork(itemId, teammateId, root, note, true)
      return r.kind === 'started' && r.panelId !== undefined ? { ok: true, panelId: r.panelId } : { ok: false, reason: r.kind === 'refused' ? unlessMoved(r.reason) : 'no conversation was opened' }
    },
    async join(l, teammateId, item) {
      // M1250. What this agent runs on, before what the task says.
      const start = startOn((engine().teammates ?? []).find((t) => t.id === teammateId), item, true)
      // The canvas's own verb takes a standing order for the agent; the contract's type only names what most callers use.
      // After a relaunch main gives it again (`roomPromptFor`).
      const opts = { cwd: l.path, teammateId, title: item.title, quiet: true as const, ...start, ...(BACKENDS[backendOf(start)].appendsPrompt ? { appendSystemPrompt: ROOM_PROMPT } : {}) }
      const r = await engine().beginNewChat(opts)
      return r.kind === 'spawned' && r.id !== undefined ? { ok: true, panelId: r.id } : { ok: false, reason: r.kind === 'refused' ? unlessMoved(r.reason) : 'no conversation was opened' }
    },
    async send(panelId, text) {
      engine()
      return sendRefusalSentence(await window.canvas.agentSession.send(panelId, text, []))
    },
    identity: (root, base) => window.canvas.review.identity({ root, base }),
    async commit(l, message) {
      const paths = await loose(l)
      if (paths.length === 0) return null
      const r = await window.canvas.review.commit({ root: l.path, paths: paths.map((f) => f.path), message })
      if (r.kind === 'committed' || r.kind === 'nothing-to-commit') return null
      return 'detail' in r ? r.detail : 'its files were still changing'
    },
    loose: (l) => loose(l).catch(() => null),
    clashes: (l) => window.canvas.lane.clashes(l.path),
    async head(l) {
      const s = await window.canvas.board.laneStatus({ path: l.path, root: l.root })
      return s.kind === 'lane' ? s.head ?? null : null
    },
    async runs(itemId, l) {
      const by = new Map((await window.canvas.watcher.list()).map((s) => [s.id, s]))
      const mine = watchers(itemId, l).flatMap((w) => { const s = by.get(w.id); return s === undefined ? [] : [{ ...s, ...w } satisfies WatcherCheckInput] })
      return checksFromWatchers(mine, undefined).map((c): CheckRun => { const tail = by.get(c.panelId)?.tail; return tail === undefined ? c : { ...c, tail } })
    },
    async run(itemId, command, l) {
      const argv = watcherArgv(command)
      const again = argv === null ? undefined : watchers(itemId, l).find((w) => w.command === argv.command && w.args.join('\0') === argv.args.join('\0'))
      // The same check in the same folder is the same panel, run once more.
      if (again !== undefined && (await window.canvas.watcher.list()).some((s) => s.id === again.id)) { await window.canvas.watcher.run(again.id); return null }
      const on = engine().taskContextFor(itemId)?.onRunChecks
      return on === undefined ? 'its folder has not been read yet' : on(itemId, command, true).then((no) => (no === null ? null : unlessMoved(no)))
    },
    behind: (itemId) => roomWaitingOf(itemId)?.behind === true,
    update: (l) => window.canvas.lane.update(l.path),
    async allow(panelId, requestId, itemId) {
      if (isAnswered(panelId, requestId)) return true
      const asked = getChat(panelId).snapshot?.pending.find((p) => p.requestId === requestId)
      const room = rooms.get()?.find((r) => r.plan.some((w) => w.itemId === itemId))
      if (asked === undefined || room === undefined) return true
      const cwd = getChat(panelId).snapshot?.cwd ?? '', use = ownWork(asked.toolName, asked.input, cwd, engine().workItemsRef.current.find((i) => i.id === itemId)?.checks)
      // What the rule said yes to a moment ago may not be so now: a check left its task, or the agent went to other work.
      noteChecks(engine().workItemsRef.current)
      const now = roomFacts(room).requests.find((r) => r.id === requestId && room.team.some((s) => s.agentId === r.agentId && s.panelId === panelId))
      if (now === undefined || answerRequest(room.rule, now).who !== 'rule') return false
      // A rule that says yes to the same thing anywhere in the folder has nothing to ask the disk.
      if (room.rule === 'ask' && (use === null || !await noLink(cwd, use.places, async (path) => window.canvas.files.list(path, true)).catch(() => false))) { leaveToYou(panelId, requestId); return true }
      // The disk took a moment, and the person may have been quicker.
      if (isAnswered(panelId, requestId)) return true
      markAnswered(panelId, requestId)
      const took = await window.canvas.agentSession.answer({ id: panelId, requestId, answer: { allow: true } }).catch((e: unknown) => { unmarkAnswered(panelId, requestId); throw e })
      if (!took) return true
      // The app answered, by the rule. The record must not say that a person did.
      void recordOrchEvent({ runId: adoptedRunId(panelId), panelId, itemId, event: 'permission', source: 'app', key: `p:${requestId}`, title: permissionRecordTitle(true, undefined, { toolName: asked.toolName, argument: toolArgument(asked.input) }), detail: 'By the rule of its room' })
      return true
    }
  }
}
