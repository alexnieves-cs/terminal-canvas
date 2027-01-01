/**
 * M1291. The first card on the real floor, with the lead's own prompt bar under
 * it: `npm run dev:web`, then /one-first/. Not in the published site. Only the
 * bridge is played, so every state of a computer can be looked at.
 *
 *   ?have=ready | signed-out | missing | codex | silent | slow   &theme=light|dark
 *   &git=none   &panels=1   &tasks=1   &rooms=1   &rooms=late   &save=no | slow   &keep=1 (what was stored stays)
 */
import '@renderer/tokens.css'
import '@renderer/styles.css'
import '@renderer/one/one.css'
import { createRoot } from 'react-dom/client'
import { useRef, useState, type JSX } from 'react'
import { planFromWords, type LeadPlanResult } from '@shared/lead'
import { newRoom, saveRooms, type Room } from '@shared/rooms'
import type { PersistedTeammate } from '@shared/teammates'
import { removeWorkItem, upsertWorkItem, type PersistedWorkItem } from '@shared/work-items'
import type { EnvReport } from '@shared/env-report'
import { createRoomsClient } from '@renderer/rooms/rooms-client'
import type { OneEngine, Place } from '@renderer/one/contract'
import { ZoomStage } from '@renderer/one/camera/ZoomStage'
import { LevelBar } from '@renderer/one/camera/LevelBar'
import Floor from '@renderer/one/floor'
import { NOBODY } from '@renderer/one/floor/facts'
import { useRooms } from '@renderer/one/use-rooms'
import LeadPart from '@renderer/one/lead'
import LeadKeeper from '@renderer/one/lead/keeper'
import { LeadPlan } from '@renderer/one/lead/plan'
import FirstPart from '@renderer/one/first'
import { SKYLINE_BEFORE } from '@renderer/one/first/skyline-before'

const ask = new URLSearchParams(location.search)
document.documentElement.dataset.theme = ask.get('theme') === 'dark' ? 'dark' : 'light'
if (!ask.has('keep')) localStorage.clear()
const FOLDER = '/Users/me/Library/Application Support/Terminal Canvas/practice/first-a1/skyline'

/** What the page did, and the computer it plays, for the suite that drives it. */
const log = { practice: 0, have: ask.get('have') ?? 'ready', git: ask.get('git') ?? 'yes', reports: [] as boolean[], prepared: [] as unknown[], plans: [] as unknown[], places: [] as Place[], move: (): void => {}, drawn: [] as unknown[], accept: async (): Promise<void> => {} }
Object.assign(window, { firstLog: log })

const report = async (again?: boolean): Promise<EnvReport> => {
  log.reports.push(again === true)
  if (log.have === 'slow') await new Promise(() => {})
  const has = (name: string): boolean => (name === 'claude' ? log.have === 'ready' || log.have === 'signed-out' : name === 'codex' && log.have === 'codex')
  return {
    probedAt: 1, shell: { path: '/bin/zsh', ok: log.have !== 'silent' }, pathEntries: [],
    clis: (['claude', 'codex', 'gemini'] as const).map((name) => ({ name, path: has(name) ? `/Users/me/.local/bin/${name}` : null, ...(has(name) ? { version: '2.1.357 (Claude Code)', signIn: log.have === 'signed-out' ? 'none' as const : 'found' as const } : {}) })),
    tmux: { kind: 'direct', reason: '', path: null }, layout: { path: '', backupWritten: false }, envKeys: [], control: null
  }
}
let stored: Room[] = [], team: PersistedTeammate[] = []
if (ask.get('rooms') === '1') { const r = newRoom({ id: 'r1', name: 'Web app', goal: 'Ship it', at: 1 }); if (r.ok) stored = [r.value] }
const never = (): (() => void) => () => {}
Object.assign(window, { canvas: {
  env: { report },
  practice: { picture: async (dir: string, name: string) => { log.drawn.push([dir, name]); await new Promise((r) => setTimeout(r, 60)); return name === 'no' ? { kind: 'refused', reason: 'the script did not finish' } : { kind: 'picture', svg: SKYLINE_BEFORE } }, room: async () => { log.practice += 1 }, prepare: async (project: unknown) => { log.prepared.push(project); await new Promise((r) => setTimeout(r, 120)); return log.git === 'none' ? { kind: 'refused', reason: 'git was not found on this computer' } : { kind: 'ready', dir: FOLDER, git: true } } },
  lead: { plan: async (req: { goal: string }): Promise<LeadPlanResult> => { log.plans.push(req); await new Promise((r) => setTimeout(r, 100)); return planFromWords(req.goal, { always: ['make test'], more: [], notes: [], scripts: {} }, 'This is a page') } },
  settings: { list: async () => [], onChanged: never },
  worktree: { list: async () => [] },
  teammate: { list: async () => structuredClone(team), save: async (t: PersistedTeammate) => { team = [...team.filter((x) => x.id !== t.id), t]; return t }, choosePlace: async () => null },
  workspace: { list: async () => [{ id: 'first', name: 'Mine', panelIds: [], active: true }] },
  git: { root: async (dir: string) => dir },
  file: { pathForFile: () => '' }
} })
const rooms = createRoomsClient({
  list: async () => { if (ask.get('rooms') === 'late') await new Promise(() => {}); return structuredClone(stored) },
  save: async (_w, s) => { if (ask.get('save') === 'no') return { kind: 'refused', reason: 'The disk is full' }; if (ask.get('save') === 'slow') await new Promise((d) => setTimeout(d, 300)); const r = saveRooms(stored, s); if (r.kind === 'saved') stored = r.rooms; return structuredClone(r) }
}, 'w')
void rooms.load()
/** What was asked for is in the project: the last step of a room, without the agents of the ones before. */
log.accept = async () => { await rooms.change((all) => ({ ok: true, value: all.map((r) => ({ ...r, handovers: r.plan.map((w) => ({ itemId: w.itemId, events: [{ kind: 'accepted' as const, by: 'outside' as const, at: Date.now(), merged: { into: 'main', sha: 'c'.repeat(40), at: Date.now() } }] })) })) })) }

function Page(): JSX.Element {
  const [items, setItems] = useState<PersistedWorkItem[]>(ask.has('tasks') ? [{ id: 't1', title: 'Fix the login', status: 'todo', createdAt: 1, updatedAt: 1 } as unknown as PersistedWorkItem] : [])
  const [workspaceId, setWorkspaceId] = useState('first')
  log.move = () => setWorkspaceId('second')
  const [teammates, setTeammates] = useState<PersistedTeammate[]>([])
  const [place, setPlace] = useState<Place>({ level: 'floor' })
  const all = useRooms(rooms)
  const itemsRef = useRef(items)
  const set = (next: PersistedWorkItem[]): void => { itemsRef.current = next; setItems(next) }
  const panels = ask.has('panels') ? [{ kind: 'terminal', rect: { id: 'p1', x: 0, y: 0, w: 1, h: 1 }, terminal: { cwd: '/Users/me/code' }, spec: { cwd: '/Users/me/code' } }] : []
  const engine = {
    workspaceId, workspaceName: 'Mine', rooms, panels, panelsRef: { current: panels }, workItems: items, workItemsRef: itemsRef, teammates,
    taskContextFor: () => undefined, reloadTeammates: async () => { setTeammates(structuredClone(team)) },
    paletteActions: {
      addWorkItem: (t: PersistedWorkItem) => set(upsertWorkItem(itemsRef.current, t, Date.now())),
      removeWorkItem: (id: string) => { const r = removeWorkItem(itemsRef.current, id, { starting: false, onCanvas: false, inCloud: false }); if (r.kind === 'refused') return r; set(r.items); return { kind: 'ran' } }
    }
  } as unknown as OneEngine
  const go = (to: Place): void => { log.places.push(to); setPlace(to) }
  const nameOf = (p: Place): string => (p.level === 'floor' ? 'The floor' : all?.find((r) => r.id === p.roomId)?.name ?? '')
  return (
    <div className="one" data-eight data-level={place.level}>
      <main className="one__stage">
        <ZoomStage place={place} go={go} roomIds={(all ?? []).map((r) => r.id)} clear={{ top: 186, bottom: 132 }} lightsOf={() => []} nameOf={nameOf}
          floor={(plan, shown, hint) => <Floor floor={all === null || all.length === 0 ? [] : null} outside={NOBODY} unread={null} rooms={all} plan={plan} shown={shown} go={go} hint={hint} />}
          part={(p) => (p.level === 'room' ? <div style={{ position: 'absolute', left: 20, top: 70, bottom: 140, width: 320 }}><LeadPlan engine={engine} roomId={p.roomId} /></div> : null)} />
      </main>
      <LevelBar place={place} go={go} nameOf={nameOf} inward={() => {}} />
      <LeadPart engine={engine} place={place} go={go} shown />
      <FirstPart engine={engine} place={place} go={go} shown />
      <LeadKeeper engine={engine} />
    </div>
  )
}
createRoot(document.getElementById('root') as HTMLElement).render(<Page />)
