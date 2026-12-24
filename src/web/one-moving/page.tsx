/**
 * M1302. Moving an old canvas into rooms, on the real floor and the real room:
 * `npm run dev:web`, then /one-moving/. Not in the published site. The canvas is
 * 7.0.0's year of work, the plan and the rooms are the app's own; only main's
 * file is played.
 *
 *   ?theme=light|dark   &many=200 (that many panels and tasks)   &rooms=1 (one there already)
 *   &look=newer|none   &make=changed|refused   &keep=1 (what was stored stays)
 */
import '@renderer/tokens.css'
import '@renderer/styles.css'
import '@renderer/one/one.css'
import { useState, type JSX } from 'react'
import { createRoot } from 'react-dom/client'
import year from '../../../scripts/fixtures/moving/v7.0.0.layout.json?raw'
import { parseLayout } from '@shared/layout-schema'
import { makeRooms, planMove, unmakeRooms, type MoveChanges, type MovingDoor } from '@shared/moving'
import { newRoom, saveRooms, type Room } from '@shared/rooms'
import { createRoomsClient } from '@renderer/rooms/rooms-client'
import { Ground } from '@renderer/eight'
import type { OneEngine, Place } from '@renderer/one/contract'
import { ZoomStage } from '@renderer/one/camera/ZoomStage'
import { LevelBar } from '@renderer/one/camera/LevelBar'
import Floor from '@renderer/one/floor'
import { useFloor } from '@renderer/one/floor/use-floor'
import RoomPart from '@renderer/one/room'
import LeadPart from '@renderer/one/lead'
import MovingPart from '@renderer/one/moving'

const ask = new URLSearchParams(location.search)
document.documentElement.dataset.theme = ask.get('theme') === 'dark' ? 'dark' : 'light'
if (!ask.has('keep')) localStorage.clear()

const layout = parseLayout(year).snapshot, ws = layout.workspaces.find((w) => w.id === layout.activeWorkspaceId)!
const many = Number(ask.get('many') ?? 0)
if (many > 0) {
  const chat = ws.panels.find((p) => p.kind === 'chat')!, item = ws.workItems![0]!
  Object.assign(ws, {
    groups: [], runs: [],
    panels: Array.from({ length: many }, (_, i) => ({ ...chat, id: `n${i + 1000}`, title: undefined, links: undefined, connectors: undefined, wires: undefined, chat: { ...(chat as { chat: object }).chat, teammateId: undefined, sessionId: `s${i}`, cwd: `/work/project-${i % 20}` } })),
    workItems: Array.from({ length: many }, (_, i) => ({ ...item, id: `t${i}`, title: `Piece of work number ${i + 1}`, panelId: `n${i + 1000}`, merged: undefined, worktreeId: undefined, teammateId: undefined, state: 'todo' }))
  })
}
let stored: Room[] = [], moves = 0, make = ask.get('make')
if (ask.has('rooms')) { const r = newRoom({ id: 'mine', name: 'My own room', goal: 'Something I began here', at: 1 }); if (r.ok) stored = [r.value] }

/** What the page was asked, for the suite that drives it. */
const log = { looks: [] as (MoveChanges | undefined)[], makes: [] as MoveChanges[], undone: [] as string[], settings: [] as unknown[], shown: [] as string[], rooms: () => stored }
Object.assign(window, { movingLog: log })
const plan = (changes?: MoveChanges): { kind: 'plan'; plan: NonNullable<ReturnType<typeof planMove>>; seal: string } => { ws.rooms = stored; const p = planMove(layout, ws.id, changes)!; return { kind: 'plan', plan: p, seal: JSON.stringify([p.rooms, p.unmet]) } }
const moving: MovingDoor = {
  look: async (_id, changes) => { log.looks.push(changes); return ask.get('look') === 'newer' ? { kind: 'refused', newer: true, reason: 'A newer Terminal Canvas saved your canvas, and this one cannot read it' } : ask.get('look') === 'none' ? { kind: 'refused', reason: 'Not in the preview' } : structuredClone(plan(changes)) },
  make: async (_id, changes, seal) => {
    log.makes.push(changes)
    if (make === 'refused') return { kind: 'refused', reason: 'The disk is full' }
    const now = plan(changes)
    if (make === 'changed') { make = null; ws.workItems!.shift(); return { ...plan(changes), kind: 'changed' } }
    if (now.seal !== seal) return { ...now, kind: 'changed' }
    const id = `m${(moves += 1)}`, made = makeRooms(now.plan, stored, { id, at: Date.now() })
    if (!made.ok) return { kind: 'refused', reason: made.reason }
    stored = [...stored, ...made.value]
    return { kind: 'moved', moveId: id, roomIds: made.value.map((r) => r.id) }
  },
  undo: async (_id, moveId) => {
    log.undone.push(moveId)
    const left = unmakeRooms(stored, moveId)
    if (!left.ok) return { kind: 'refused', reason: left.reason }
    const gone = stored.filter((r) => !left.value.includes(r)).map((r) => r.id)
    stored = left.value
    return { kind: 'undone', roomIds: gone }
  }
}
const never = (): (() => void) => () => {}
Object.assign(window, { canvas: {
  moving,
  settings: { list: async () => [], onChanged: never, set: async (...a: unknown[]) => { log.settings.push(a) } },
  worktree: { list: async () => [] }, teammate: { list: async () => layout.teammates }, git: { root: async (d: string) => d }, file: { pathForFile: () => '' },
  workspace: { list: async () => [{ id: ws.id, name: ws.name, panelIds: [], active: true }] }
} })
const rooms = createRoomsClient({ list: async () => structuredClone(stored), save: async (_w, s) => { const r = saveRooms(stored, s); if (r.kind === 'saved') stored = r.rooms; return structuredClone(r) } }, ws.id)

const panels = ws.panels.map((p) => ({ ...p, kind: p.kind ?? 'terminal', spec: { cwd: 'cwd' in p ? p.cwd : '' }, terminal: { cwd: 'cwd' in p ? p.cwd : '' }, rect: { id: p.id, x: 0, y: 0, w: 1, h: 1 } }))
const workItems = [...ws.workItems ?? []]
const engine = {
  workspaceId: ws.id, workspaceName: ws.name, rooms, panels, panelsRef: { current: panels }, workItems, workItemsRef: { current: workItems }, teammates: layout.teammates,
  taskMemberships: [], taskQueue: [], presetRows: [], pendingApprovals: [], reloadTeammates: async () => {},
  registry: { subscribe: never, get: () => undefined, version: () => 0, asking: () => false },
  paletteActions: { goToPanel: (id: string) => { log.shown.push(id) } }
} as unknown as OneEngine

function Page(): JSX.Element {
  const [place, go] = useState<Place>({ level: 'floor' })
  const { rooms: floor, outside } = useFloor(engine)
  const nameOf = (p: Place): string => (p.level === 'floor' ? 'The floor' : floor?.find((r) => r.id === p.roomId)?.name ?? 'A room')
  return (
    <div className="one" data-eight data-level={place.level} tabIndex={-1}>
      <Ground lights={[]} />
      <main className="one__stage">
        <ZoomStage place={place} go={go} roomIds={(floor ?? []).map((r) => r.id)} clear={{ top: 186, bottom: 132 }} lightsOf={() => []} nameOf={nameOf}
          floor={(at, shown, hint) => <Floor floor={floor} outside={outside} unread={null} rooms={rooms.get()} plan={at} shown={shown} go={go} hint={hint} />}
          part={(p, shown) => (p.level === 'room' ? <RoomPart engine={engine} place={p} go={go} shown={shown} /> : null)} />
      </main>
      <LevelBar place={place} go={go} nameOf={nameOf} inward={() => {}} />
      <LeadPart engine={engine} place={place} go={go} shown />
      <MovingPart engine={engine} place={place} go={go} shown />
      <button type="button" className="z8-btn one__leave" data-look="quiet">Back to the current app</button>
    </div>
  )
}
void rooms.load().then(() => createRoot(document.getElementById('root') as HTMLElement).render(<Page />))
