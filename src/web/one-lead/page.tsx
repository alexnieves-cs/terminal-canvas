/**
 * M1132. The lead's surfaces over a room in memory: `npm run dev:web`, then
 * /one-lead/. Not in the published site. The desk, the rooms and the board are
 * the app's own; only the bridge is played, and the planner answers with a
 * fixed plan, so every state can be looked at and driven without an agent.
 *
 *   ?scene=empty | draft | bare | running | stuck | refused     &theme=light|dark
 */
import '@renderer/tokens.css'
import '@renderer/styles.css'
import { createRoot } from 'react-dom/client'
import { useMemo, useRef, useState, type JSX } from 'react'
import { Card, Ground } from '@renderer/eight'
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
import { useRooms } from '@renderer/one/use-rooms'
import './page.css'

const ask = new URLSearchParams(location.search)
const scene = ask.get('scene') ?? 'empty'
/** The scenes whose plan has started. */
const live = scene === 'running' || scene === 'stuck' || scene === 'held' || scene === 'halted'
const theme = (ask.get('theme') === 'dark' ? 'dark' : 'light')
document.documentElement.dataset.theme = theme
const FOLDER = '/Users/me/code/recipes'

/** What the page did, for the suite that drives it. */
const log = { plans: [] as unknown[], sent: [] as string[], puts: 0 }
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
const never = (): (() => void) => () => {}
Object.assign(window, { canvas: {
  lead: { plan },
  settings: { list: async () => [{ id: 'agents.maxConcurrent', value: 0 }], onChanged: never },
  worktree: { list: async () => { await new Promise((r) => setTimeout(r, 150)); return [] } },
  teammate: { list: async () => structuredClone(team), save: async (t: PersistedTeammate) => { team = [...team.filter((x) => x.id !== t.id), t]; return t }, choosePlace: async () => FOLDER },
  workspace: { list: async () => [{ id: `page-${scene}`, name: 'Recipes', panelIds: [], active: true }] },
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
  const panels = [{ kind: 'chat', rect: { id: 'chat-1', x: 0, y: 0, w: 1, h: 1 }, chat: { cwd: FOLDER } }]
  const engine = {
    workspaceId: `page-${scene}`, workspaceName: 'Recipes', rooms, panels, panelsRef: { current: panels }, workItems: items, workItemsRef: itemsRef, teammates,
    reloadTeammates: async () => { setTeammates(structuredClone(team)) },
    paletteActions: {
      addWorkItem: (t: PersistedWorkItem) => set(upsertWorkItem(itemsRef.current, scene === 'stuck' ? { ...t, worktreeId: 'lane' } : t, Date.now())),
      removeWorkItem: (id: string) => { const r = removeWorkItem(itemsRef.current, id, { starting: false, onCanvas: false, inCloud: false }); if (r.kind === 'refused') return r; set(r.items); return { kind: 'ran' } }
    }
  } as unknown as OneEngine
  const latest = useRef(engine)
  latest.current = engine
  useMemo(() => {
    if (!ask.has('keep')) for (const k of Object.keys(localStorage)) if (k.startsWith('tc-lead:page-')) localStorage.removeItem(k)
    void rooms.load().then(async () => {
      if (scene === 'empty') return
      const desk = deskFor(latest.current)
      const r = await desk.ask({ goal: 'Members can take their recipes with them', folder: FOLDER, name: 'Web app', ...(live ? { rule: 'ask-risky' as const } : {}) })
      if (!r.ok) throw new Error(r.reason)
      setPlace({ level: 'room', roomId: r.value.roomId })
      if (!live) return
      while (rooms.get()?.[0]?.plan.length === 0) await new Promise((x) => setTimeout(x, 40))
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
