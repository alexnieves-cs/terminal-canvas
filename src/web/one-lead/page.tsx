/**
 * M1132. The lead's surfaces over a room in memory: `npm run dev:web`, then
 * /one-lead/. Not in the published site. The desk, the rooms and the board are
 * the app's own; only the bridge is played, and the planner answers with a
 * fixed plan, so every state can be looked at and driven without an agent.
 *
 *   ?scene=empty | draft | bare | running | stuck | refused | answers   &more=5     &theme=light|dark
 *
 * `answers` (M1232) has something to ask about: one task merged, one that came back
 * broken with a run that failed, one waiting for you, and what each agent has cost.
 */
import '@renderer/tokens.css'
import '@renderer/styles.css'
import { createRoot } from 'react-dom/client'
import { useMemo, useRef, useState, type JSX } from 'react'
import { Card, Ground } from '@renderer/eight'
import type { JudgeRequest } from '@shared/answers'
import { planFromWords, readPlan, type LeadPlanResult, type RepoChecks } from '@shared/lead'
import { makeMove, newRoom, recordHandover, saveRooms, type HandoverEvent, type Room, type RoomResult } from '@shared/rooms'
import type { PersistedTeammate } from '@shared/teammates'
import { removeWorkItem, upsertWorkItem, type PersistedWorkItem } from '@shared/work-items'
import { createRoomsClient } from '@renderer/rooms/rooms-client'
import { applyChatEvent, markAnswered, seedChat } from '@renderer/chat/chat-store'
import type { OneEngine, Place } from '@renderer/one/contract'
import LeadPart from '@renderer/one/lead'
import LeadKeeper from '@renderer/one/lead/keeper'
import { LeadPlan } from '@renderer/one/lead/plan'
import { deskFor } from '@renderer/one/lead/desk-for'
import { sayToLead } from '@renderer/one/answers/say'
import { useRooms } from '@renderer/one/use-rooms'
import './page.css'

const ask = new URLSearchParams(location.search)
const scene = ask.get('scene') ?? 'empty'
/** The scenes whose plan has started. */
const live = scene === 'running' || scene === 'stuck' || scene === 'held' || scene === 'halted' || scene === 'answers'
const theme = (ask.get('theme') === 'dark' ? 'dark' : 'light')
document.documentElement.dataset.theme = theme
const FOLDER = '/Users/me/code/recipes'

/** What the page did, for the suite that drives it. */
const log = { plans: [] as unknown[], asked: [] as JudgeRequest[], refreshed: [] as string[], opened: [] as string[], sent: [] as string[], puts: 0 }
/** An agent's chat, played: what it asks for, and that you answered it. */
Object.assign(window, { leadLog: log, leadChat: { applyChatEvent, markAnswered, seedChat } })

let stored: Room[] = []
let team: PersistedTeammate[] = []
const checks: RepoChecks = scene === 'bare' ? { always: [], more: [], notes: [], scripts: {} } : { always: ['npm test'], more: [], notes: [], scripts: { test: 'vitest run' } }
const PLAN = {
  why: 'The file has to exist before the button can offer it, so the button waits',
  tasks: [
    { id: 'csv', title: 'Write a member’s recipes to a CSV file', detail: 'Add `exportRecipes(memberId)`: one row for each recipe, with its title, its ingredients and its steps. Quote what needs quoting.', done: 'A recipe with a comma and a line break in it comes back the same', after: [], checks: [] },
    { id: 'button', title: 'Put an Export button on the recipes page', detail: 'Call the export and save the file with the member’s name and the date.', done: 'Pressing it saves a file', after: ['csv'], checks: [] },
    { id: 'guide', title: 'Say in the guide how to take your recipes with you', detail: 'One short page, linked from Your account.', done: '', after: [], checks: [] }
  ]
}
const plan = async (req: { goal: string }): Promise<LeadPlanResult> => {
  log.plans.push(req)
  await new Promise((r) => setTimeout(r, Number(ask.get('think') ?? 250)))
  if (scene === 'refused') return planFromWords(req.goal, checks, 'Claude Code was not found on this computer')
  const r = readPlan(PLAN, checks)
  return r.kind === 'plan' ? { kind: 'plan', plan: { ...r.plan, costUsd: 0.33 } } : r
}
const HOUR = 3_600_000, T = Date.now(), rev = (n: number): { base: string; content: string } => ({ base: 'abc', content: String(n).repeat(32) })
const RUNS = [{ panelId: 'term', command: 'npm test', cwd: '/lanes/1', startedAt: T - 0.7 * HOUR - 9000, endedAt: T - 0.7 * HOUR, exitCode: 1, tested: rev(2), outputId: 'run-1' }, ...[[0, 2.9, 1], [2, 0.55, 3]].map(([lane, ago, n]) => ({ panelId: 'term', command: 'npm test', cwd: `/lanes/${lane}`, startedAt: T - ago! * HOUR - 9000, endedAt: T - ago! * HOUR, exitCode: 0, tested: rev(n!), outputId: `run-${lane}${n}` }))]
const PRINTED = `> recipes@4.2.0 test\n> vitest run\n  with GITHUB_TOKEN=ghp_${'a1B2'.repeat(9)}\n\n ✓ src/export/csv.test.ts (6 tests) 41ms\n ❯ src/recipes/page.test.tsx (3 tests | 1 failed) 212ms\n   × saves a file named for the member and the day\n     → expected 'recipes-.csv' to be 'recipes-mina-2026-12-24.csv'\n\n FAIL  src/recipes/page.test.tsx > saves a file named for the member and the day\nAssertionError: expected 'recipes-.csv' to be 'recipes-mina-2026-12-24.csv'\n ❯ src/recipes/page.test.tsx:48:27\n\n Test Files  1 failed | 1 passed (2)\n      Tests  1 failed | 8 passed (9)\n   Duration  1.94s\n`
const never = (): (() => void) => () => {}
Object.assign(window, { canvas: {
  lead: { plan, answer: async (req: JudgeRequest) => {
    log.asked.push(req)
    await new Promise((r) => setTimeout(r, Number(ask.get('ponder') ?? 250)))
    if (ask.has('mute')) return { kind: 'refused', reason: 'Claude Code was not found on this computer' }
    // What it may say is main's to decide; the page plays a reply that got through.
    const at = req.facts.find((x) => x.stage === 'fixing') ?? req.facts[0]
    return at === undefined ? { kind: 'judged', say: [], missing: 'Give a room something to do.' } : { kind: 'judged', say: [{ text: 'The Export button came back broken, and one agent is putting it right.', cards: [at.id] }], missing: 'Read what npm test printed to see which file it stopped at.', costUsd: 0.02 }
  } },
  ledger: { list: async (panelId: string) => (scene === 'answers' && panelId === 'term' ? RUNS : []), output: async (id: string) => { const run = RUNS.find((r) => r.outputId === id); return run === undefined ? { kind: 'missing' } : { kind: 'ok', record: { v: 1, runId: id, panelId: 'term', source: 'shell', command: run.command, cwd: run.cwd, startedAt: run.startedAt, endedAt: run.endedAt, exitCode: run.exitCode, signal: null, head: PRINTED, tail: '', elided: 0 } } } },
  review: { identity: async (t: { root: string }) => rev(Number(t.root.slice(-1)) + 1) },
  settings: { list: async () => [{ id: 'agents.maxConcurrent', value: 0 }], onChanged: never },
  worktree: { list: async () => { await new Promise((r) => setTimeout(r, 150)); return [] } },
  teammate: { list: async () => structuredClone(team), save: async (t: PersistedTeammate) => { team = [...team.filter((x) => x.id !== t.id), t]; return t }, choosePlace: async () => FOLDER },
  workspace: { list: async () => [{ id: `page-${scene}`, name: 'Recipes', panelIds: [], active: true }] },
  editor: { open: async (t: { path: string }) => { log.opened.push(t.path); return t.path.includes('missing') ? { kind: 'refused', reason: 'There is no file there' } : { kind: 'opened' } } },
  git: { root: async (dir: string) => (dir === FOLDER ? dir : null) },
  file: { pathForFile: (f: File) => (f.name.startsWith('Pasted') ? '' : `/Users/me/Desktop/${f.name}`) },
  asset: { put: async () => { log.puts += 1; return { kind: 'stored', id: 'a1', path: '/Users/me/.terminal-canvas/assets/a1.png', mediaType: 'image/png', bytes: 3, wrote: true, prunedCount: 0 } } },
  agentSession: { send: async (_id: string, text: string) => { log.sent.push(text); return 'sent' } }
} })

const rooms = createRoomsClient({
  list: async () => structuredClone(stored),
  save: async (_w, s) => { const r = saveRooms(stored, s); if (r.kind === 'saved') stored = r.rooms; return structuredClone(r) }
}, 'w')
/** The room is changed as an agent or you would, from the suite. `n`: which task of the plan. */
Object.assign(window, { leadPlay: (act: (room: Room, tell: (room: Room, n: number, e: object) => Room) => Room) => rooms.change((all) => ({ ok: true, value: [act({ ...all[0]! }, (room, n, e) => must(recordHandover(room, room.plan[n]!.itemId, { at: Date.now() + 100, ...e } as HandoverEvent, []))), ...all.slice(1)] })) })
const must = <T,>(r: RoomResult<T>): T => { if (!r.ok) throw new Error(r.reason); return r.value }

function Page(): JSX.Element {
  const [items, setItems] = useState<PersistedWorkItem[]>([])
  const [teammates, setTeammates] = useState<PersistedTeammate[]>(team)
  const [place, setPlace] = useState<Place>({ level: 'floor' })
  const itemsRef = useRef(items)
  const set = (next: PersistedWorkItem[]): void => { itemsRef.current = next; setItems(next) }
  const panels = [...['chat-1', ...(scene === 'answers' ? ['chat-a', 'chat-b', 'chat-c'] : [])].map((id) => ({ kind: 'chat', rect: { id, x: 0, y: 0, w: 1, h: 1 }, chat: { cwd: FOLDER } })), ...(scene === 'answers' ? [{ kind: 'terminal', rect: { id: 'term', x: 0, y: 0, w: 1, h: 1 }, spec: { command: 'zsh', args: [], cwd: '/lanes/1' } }] : [])]
  const folders = [{ files: 3, added: 148, removed: 6 }, { files: 4, added: 97, removed: 31 }, { files: 1, added: 24, removed: 0 }]
  const engine = {
    workspaceId: `page-${scene}`, workspaceName: 'Recipes', rooms, panels, panelsRef: { current: panels }, workItems: items, workItemsRef: itemsRef, teammates,
    registry: { get: () => undefined },
    taskContextFor: (id: string) => {
      const row = scene === 'answers' ? rooms.get()?.[0]?.plan.findIndex((w) => w.itemId === id) ?? -1 : -1, n = row < 0 ? row : row % folders.length, item = itemsRef.current.find((w) => w.id === id)
      if (n < 0 || item === undefined) return undefined
      return { lanePath: `/lanes/${n}`, watchers: [], handoff: { changes: { files: folders[n]!.files, added: folders[n]!.added, removed: folders[n]!.removed, identity: rev(n + 1), entries: [], elided: 0, truncated: false } }, onRefresh: () => { log.refreshed.push(id) } }
    },
    reloadTeammates: async () => { setTeammates(structuredClone(team)) },
    paletteActions: {
      addWorkItem: (t: PersistedWorkItem) => set(upsertWorkItem(itemsRef.current, scene === 'stuck' ? { ...t, worktreeId: 'lane' } : t, Date.now())),
      removeWorkItem: (id: string) => { const r = removeWorkItem(itemsRef.current, id, { starting: false, onCanvas: false, inCloud: false }); if (r.kind === 'refused') return r; set(r.items); return { kind: 'ran' } }
    }
  } as unknown as OneEngine
  const latest = useRef(engine)
  latest.current = engine
  Object.assign(window, { leadSay: (text: string, roomId?: string) => sayToLead(latest.current, { text, ...(roomId === undefined ? {} : { roomId }) }) })
  useMemo(() => {
    if (!ask.has('keep')) for (const k of Object.keys(localStorage)) if (k.startsWith('tc-lead:page-') || k.startsWith('tc-answers:page-')) localStorage.removeItem(k)
    void rooms.load().then(async () => {
      if (scene === 'empty') return
      const desk = deskFor(latest.current)
      const r = await desk.ask({ goal: 'Members can take their recipes with them', folder: FOLDER, name: 'Web app', ...(live ? { rule: 'ask-risky' as const } : {}) })
      if (!r.ok) throw new Error(r.reason)
      setPlace({ level: 'room', roomId: r.value.roomId })
      if (!live) return
      while (rooms.get()?.[0]?.plan.length === 0) await new Promise((x) => setTimeout(x, 40))
      // A goal given to the room later, so that its plan is longer than one goal makes it.
      const more = Array.from({ length: Number(ask.get('more') ?? 0) }, (_, i) => ({ itemId: `more-${i}` }))
      for (const [i, w] of more.entries()) latest.current.paletteActions.addWorkItem({ ...itemsRef.current[0]!, id: w.itemId, title: `Carry over the recipes of ${2018 + i}` })
      if (more.length > 0) {
        // You come to it when it is that long already.
        setPlace({ level: 'floor' })
        await rooms.change((all) => ({ ok: true, value: [{ ...all[0]!, plan: [...all[0]!.plan, ...more] }, ...all.slice(1)] }))
        await new Promise((x) => setTimeout(x, 60))
        setPlace({ level: 'room', roomId: r.value.roomId })
      }
      if (scene === 'answers') {
        const room = rooms.get()![0]!, [a, b, c] = room.team.map((s) => s.agentId) as [string, string, string], ids = room.plan.map((w) => w.itemId) as [string, string, string]
        const run = (n: number, at: number): object => ({ key: `l:${at}`, panelId: 'term', command: 'npm test', exitCode: 0, startedAt: at - 9000, at, tested: rev(n), change: rev(n) })
        const on = (id: string, builder: string, breaker: string, n: number, from: number): object[] => [{ kind: 'assigned', agent: builder, at: from, by: 'lead' }, { kind: 'built', agent: builder, at: from + HOUR * 0.6, change: rev(n) }, { kind: 'assigned', agent: breaker, at: from + HOUR * 0.61, by: 'lead' }].map((e) => ({ id, e }))
        const clean = (id: string, breaker: string, reader: string, n: number, from: number): object[] => [{ kind: 'held', agent: breaker, at: from + HOUR * 0.8, change: rev(n), required: ['npm test'], checks: [run(n, from + HOUR * 0.7)] }, { kind: 'assigned', agent: reader, at: from + HOUR * 0.81, by: 'lead' }, { kind: 'read', agent: reader, at: from + HOUR, change: rev(n), clean: true, said: 'Fine' }].map((e) => ({ id, e }))
        const all = [...on(ids[0], a, b, 1, T - 3.6 * HOUR), ...clean(ids[0], b, c, 1, T - 3.6 * HOUR), { id: ids[0], e: { kind: 'accepted', at: T - 2.2 * HOUR, by: 'you', change: rev(1), merged: { into: 'main', sha: 'c4f1e2a', at: T - 2.2 * HOUR } } },
          ...on(ids[1], a, b, 2, T - 1.8 * HOUR), { id: ids[1], e: { kind: 'found', agent: b, at: T - 0.7 * HOUR, change: rev(2), findings: ['The file is saved with no name and no day in it'] } }, { id: ids[1], e: { kind: 'assigned', agent: a, at: T - 0.2 * HOUR, by: 'lead' } },
          ...on(ids[2], c, b, 3, T - 1.25 * HOUR), ...clean(ids[2], b, a, 3, T - 1.25 * HOUR)] as { id: string; e: HandoverEvent }[]
        // One agent has one thing in its hands, so what happened is told in the order it happened.
        all.sort((x, y) => x.e.at - y.e.at)
        const cost = { [a]: 2.41, [b]: 0.87, [c]: 0.36 } as Record<string, number>, seats = { [a]: 'chat-a', [b]: 'chat-b', [c]: 'chat-c' } as Record<string, string>
        for (const [id, panel] of Object.entries(seats)) seedChat(panel, { snapshot: { id: panel, backend: 'claude-code', cwd: FOLDER, status: id === a ? 'streaming' : 'ready', sessionId: panel, turns: 3, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, costUsd: cost[id], pending: [], queued: 0, counters: { ignored: 0, unknown: 0, malformed: 0 } } as never })
        const did = await rooms.change((had) => ({ ok: true, value: had.map((r, i) => (i > 0 ? r : { ...all.reduce((now, x) => must(recordHandover(now, x.id, seats[(x.e as { agent?: string }).agent ?? ''] === undefined ? x.e : { ...x.e, panelId: seats[(x.e as { agent: string }).agent] } as HandoverEvent, [])), r), team: r.team.map((s) => ({ ...s, panelId: seats[s.agentId] })) })) }))
        if (!did.ok) throw new Error(did.reason)
        return
      }
      const room = rooms.get()![0]!, [a, b] = room.team.map((s) => s.agentId), t = Date.now(), change = { base: 'abc', content: '1'.repeat(32) }
      await rooms.change((all) => {
        let now = all[0]!
        const tell = (itemId: string, e: HandoverEvent): void => { now = must(recordHandover(now, itemId, e, [])) }
        tell(room.plan[0]!.itemId, { kind: 'assigned', agent: a!, at: t, by: 'lead' })
        tell(room.plan[0]!.itemId, { kind: 'built', agent: a!, at: t + 1, change })
        tell(room.plan[0]!.itemId, { kind: 'assigned', agent: b!, at: t + 2, by: 'lead' })
        if (scene === 'running' || scene === 'halted') tell(room.plan[2]!.itemId, { kind: 'assigned', agent: a!, at: t + 3, by: 'lead' })
        if (scene === 'stuck') {
          const it = room.plan[0]!.itemId, on = (n: number): typeof change => ({ base: 'abc', content: String(n).repeat(32) })
          for (const n of [1, 2, 3]) {
            tell(it, { kind: 'found', agent: b!, at: t + n * 10, change: on(n), findings: [`A quote in a title ends the row early, the ${n === 1 ? 'first' : n === 2 ? 'second' : 'third'} way`] })
            if (n === 3) break
            tell(it, { kind: 'assigned', agent: a!, at: t + n * 10 + 1, by: 'lead' })
            tell(it, { kind: 'fixed', agent: a!, at: t + n * 10 + 2, change: on(n + 1) })
            tell(it, { kind: 'assigned', agent: b!, at: t + n * 10 + 3, by: 'lead' })
          }
        }
        if (scene === 'held') {
          const it = room.plan[0]!.itemId, c = room.team[2]!.agentId
          tell(it, { kind: 'held', agent: b!, at: t + 6, change, required: ['npm test'], checks: [{ key: 'l:4', panelId: 'checks', command: 'npm test', exitCode: 0, startedAt: t + 4, at: t + 5, tested: change, change }] })
          tell(it, { kind: 'assigned', agent: c, at: t + 7, by: 'lead' })
          tell(it, { kind: 'read', agent: c, at: t + 8, change, clean: true, said: 'Fine' })
          tell(it, { kind: 'blocked', at: t + 9, why: 'Your own folder has changes that are not committed, so it could not be merged' })
        }
        if (scene === 'halted') now = { ...now, stopped: t + 10 }
        now = { ...now, team: now.team.map((s) => (s.agentId === a ? { ...s, panelId: 'chat-a' } : s)) }
        const pay = must(makeMove([now, must(newRoom({ id: 'pay', name: 'Payments', goal: 'No charge is ever taken twice', at: t }))], { kind: 'rule', roomId: 'pay', rule: 'go' }, { id: 'pay/rule', at: t, by: 'you' }))
        return { ok: true, value: pay }
      })
    })
  }, [])
  const all = useRooms(rooms)
  const room = place.level === 'floor' ? undefined : all?.find((r) => r.id === place.roomId)
  return (
    <div className="page" data-eight>
      <Ground lights={[{ id: 'a', x: 900, y: 260, state: 'build', radius: 240, weight: 0.7 }, { id: 'b', x: 1120, y: 560, state: 'check', radius: 220, weight: 0.6 }]} />
      <nav>
        <button type="button" onClick={() => setPlace({ level: 'floor' })}>Floor</button>
        {all?.map((r) => <button key={r.id} type="button" onClick={() => setPlace({ level: 'room', roomId: r.id })}>{r.name}</button>)}
        {room !== undefined && <button type="button" onClick={() => setPlace({ level: 'screen', roomId: room.id, panelId: 'chat-1' })}>A screen</button>}
      </nav>
      {place.level === 'room' && room !== undefined && <Card className="page__side"><LeadPlan engine={engine} roomId={room.id} /></Card>}
      <LeadPart engine={engine} place={place} go={setPlace} shown />
      <LeadKeeper engine={engine} />
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Page />)
