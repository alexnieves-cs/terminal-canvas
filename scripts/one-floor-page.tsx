/* A page with the real camera and the real floor on it, and thirty agents in six rooms (M1101, M1102).
   For what the app itself cannot show on a build machine: an agent changing rooms, and frame time.
   `scripts/verify-one-floor-page.cjs` builds and drives it. */
import { useCallback, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { makeMove, newRoom, recordHandover, waitingFor, type Room, type RoomAct } from '@shared/rooms'
import { ZoomStage, type ZoomHandle } from '@renderer/one/camera/ZoomStage'
import { LevelBar } from '@renderer/one/camera/LevelBar'
import type { FloorPlan } from '@renderer/one/camera/levels'
import Floor, { floorLights } from '@renderer/one/floor'
import { floorRoom, NOBODY, type FloorSource } from '@renderer/one/floor/facts'
import type { Place } from '@renderer/one/contract'
import { panelState } from '@renderer/panels/panel-state'
import '@renderer/one/one.css'

const q = new URLSearchParams(location.search)
const PER = Number(q.get('per') ?? 5)
document.documentElement.dataset.theme = q.get('theme') ?? 'light'
const NAMES = 'Ada Bram Cleo Dov Edda Finn Gala Hugo Iris Jonas Kit Lena Milo Nora Otto Pia Rafe Sol Tess Uma Vik Wren Xan Yara Zeno Alma Beck Cora Dane Esme'.split(' ')
const SIX = [['web', 'Web app', 'Members can take their recipes with them'], ['pay', 'Payments', 'No charge is ever taken twice'], ['mob', 'Mobile', 'The app opens in under a second'],
  ['api', 'Search API', 'Answers in 80 milliseconds'], ['ops', 'Infrastructure', 'Anyone can roll back in a minute'], ['doc', 'Docs and release', 'Every release explains itself']] as const
const ROOMS = Array.from({ length: Number(q.get('rooms') ?? 6) }, (_, i): readonly [string, string, string] => { const [id, name, goal] = SIX[i % 6] as (typeof SIX)[number]; return i < 6 ? [id, name, goal] : [`${id}${i}`, `${name} ${i}`, goal] })
const WORK = ['Export recipes to CSV', 'Stop the double charge on retry', 'Load the list from disk first', 'Cache the first page of results', 'Restart staging without downtime', 'Write the 8.0 notes']
const CLEAR = { top: 186, bottom: 132 }

let at = 1_766_500_000_000, n = 0
const must = <T,>(r: { ok: true; value: T } | { ok: false; reason: string }): T => { if (!r.ok) throw new Error(r.reason); return r.value }
const move = (rooms: Room[], act: RoomAct, why = 'The work needs somebody'): Room[] => must(makeMove(rooms, act, { id: `m${(n += 1)}`, at: (at += 1000), by: 'lead', why })) as Room[]
const agents = Array.from({ length: PER * ROOMS.length }, (_, i) => `p:a${i}` as const)
function start(): Room[] {
  let rooms = ROOMS.map(([id, name, goal]) => must(newRoom({ id, name, goal, at: (at += 1000) })) as Room)
  ROOMS.forEach(([roomId], r) => {
    for (let i = 0; i < PER; i += 1) rooms = move(rooms, { kind: 'hire', roomId, agentId: agents[r * PER + i] as Room['team'][number]['agentId'], panelId: `a${r * PER + i}` })
    const agent = agents[r * PER] as Room['team'][number]['agentId'], panelId = `a${r * PER}`
    rooms = move(rooms, { kind: 'plan', roomId, work: [{ itemId: `w${r}` }] }, 'Hardest part first')
    const say = (event: object): void => { rooms = rooms.map((x) => (x.id === roomId ? must(recordHandover(x, `w${r}`, { at: (at += 1000), ...event } as never, [])) as Room : x)) }
    say({ kind: 'assigned', agent, panelId, by: 'lead' })
    if (r === 1 || r === 4) say({ kind: 'blocked', why: 'The test needs a clean database' })
  })
  return rooms
}
const source = (rooms: Room[]): FloorSource => ({
  nameOf: (id) => NAMES[Number(id.slice(3)) % NAMES.length],
  stateOf: (panelId) => { const i = Number(panelId.slice(1)); return panelState({ kind: 'terminal', status: undefined, dormant: false }, i % 11 === 6 ? 'idle' : i % 13 === 7 ? 'wants-you' : 'busy') },
  titleOf: (id) => WORK[Number(id.slice(1)) % WORK.length],
  roomNameOf: (id) => rooms.find((r) => r.id === id)?.name,
  factsOf: () => ({ requests: [], questions: [] }) as unknown as Parameters<typeof waitingFor>[1]
})

function Page() {
  const [rooms, setRooms] = useState(start)
  const [place, setPlace] = useState<Place>({ level: 'floor' })
  const zoom = useRef<ZoomHandle>(null)
  const floor = useMemo(() => { const from = source(rooms); return rooms.map((r) => floorRoom(r, from)) }, [rooms])
  const order = rooms.map((r) => r.id).join(' '), ids = useMemo(() => order.split(' '), [order])
  const lightsOf = useCallback((plan: FloorPlan) => floorLights(floor, plan), [floor])
  const nameOf = (p: Place): string => (p.level === 'floor' ? 'The floor' : p.level === 'room' ? rooms.find((r) => r.id === p.roomId)?.name ?? '' : 'Screen')
  Object.assign(window, { page: {
    go: (p: Place) => { flushSync(() => { setPlace(p) }) }, step: (inward: boolean) => zoom.current?.step(inward),
    act: (act: RoomAct) => { setRooms((r) => move(r, act)) }, drop: (id: string) => { setRooms((r) => r.filter((x) => x.id !== id)) }, tick: () => { setRooms((r) => [...r]) }, agents
  } })
  return (
    <div className="one" data-eight data-level={place.level}>
      <main className="one__stage">
        <ZoomStage ref={zoom} place={place} go={setPlace} roomIds={ids} clear={CLEAR} lightsOf={lightsOf} nameOf={nameOf}
          floor={(plan, shown, hint) => <Floor floor={floor} outside={NOBODY} unread={null} rooms={rooms} plan={plan} shown={shown} go={setPlace} hint={hint} />}
          part={(p) => (p.level !== 'room' ? <p style={{ padding: 80 }}>One screen</p> : (
            <div style={{ padding: '80px 60px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
              {floor.find((r) => r.id === p.roomId)?.agents.map((a) => <button key={a.id} data-screen-of={a.panelId} style={{ height: 240, borderRadius: 20, border: 0, background: 'var(--z-sheet)', color: 'var(--z-ink)', textAlign: 'left', padding: 20, overflow: 'hidden' }}>{a.name}<pre>{Array.from({ length: 12 }, (_, i) => `line ${i} of what ${a.name} is writing`).join('\n')}</pre></button>)}
            </div>))} />
      </main>
      <LevelBar place={place} go={setPlace} nameOf={nameOf} inward={() => zoom.current?.step(true)} />
    </div>
  )
}
createRoot(document.getElementById('root') as HTMLElement).render(<Page />)
