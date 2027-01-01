/* M1278. The floor's own hook on a page, beside the hook the lead's line above the prompt bar is made from.
   `scripts/verify-one-floor-waits.cjs` builds and drives it. */
import { createRoot } from 'react-dom/client'
import { newRoom, recordHandover, type HandoverEvent, type Room } from '@shared/rooms'
import { newsFor, waitsNow } from '@shared/answers'
import { markAnswered, seedChat } from '@renderer/chat/chat-store'
import { applyAgentState } from '@renderer/session/agent-state-store'
import { noteRoom } from '@renderer/rules/ask-room'
import { useStanding } from '@renderer/one/answers/use-facts'
import { headline } from '@renderer/one/floor'
import { useFloor } from '@renderer/one/floor/use-floor'
import type { OneEngine } from '@renderer/one/contract'

const CWD = '/work/shop'
const must = <T,>(r: { ok: true; value: T } | { ok: false; reason: string }): T => { if (!r.ok) throw new Error(r.reason); return r.value }
type Chat = { status: string; pending?: { requestId: string; toolName: string; input: Record<string, unknown> }[] }

let bar: { text: string; n: number }[] | null = null, line: string | undefined
let engine: OneEngine, root: ReturnType<typeof createRoot>, listeners = new Set<() => void>(), rooms: Room[] = []
function Page() {
  const { rooms: floor, outside } = useFloor(engine), facts = useStanding(engine)
  // What the line says of it, to somebody who has been told of nothing yet.
  line = facts === undefined ? undefined : newsFor(waitsNow(facts), new Set(), () => false).news?.text
  bar = facts === undefined ? null : waitsNow(facts).map((w) => ({ text: w.text, n: w.keys.length }))
  return <p id="about">{headline(floor ?? [], 12, outside).about}</p>
}

const chat = (id: string, { status, pending = [] }: Chat): void => seedChat(id, {
  snapshot: { id, backend: 'claude', cwd: CWD, status, sessionId: `s-${id}`, turns: 1, usage: {}, pending, queued: 0, counters: {} } as never,
  turns: [{ id: 't', role: 'assistant', at: 5_000, blocks: [{ type: 'text', text: 'Done' }] }] as never
})
Object.assign(window, { page: {
  chat, noteRoom, screen: applyAgentState, markAnswered,
  /** One room, whose tasks went the way `events` says, and whose agents are `a`, `b` and `c`, and `t` in a terminal. */
  start: (events: Record<string, HandoverEvent[]>, over: Partial<Room>) => {
    root?.unmount()
    listeners = new Set()
    let room = { ...must(newRoom({ id: 'shop', name: 'Shop', goal: 'Sell', at: 1 })) as Room, team: ['a', 'b', 'c', 't'].map((p) => ({ agentId: `p:${p}`, panelId: p })) as never, plan: Object.keys(events).map((itemId) => ({ itemId })) as never } as Room
    for (const [itemId, list] of Object.entries(events)) for (const e of list) room = must(recordHandover(room, itemId, e, [])) as Room
    rooms = [{ ...room, ...over }]
    for (const id of ['a', 'b', 'c']) chat(id, { status: 'idle' })
    applyAgentState('t', 'idle')
    engine = {
      workspaceId: 'w', workItems: Object.keys(events).map((id) => ({ id, title: `Do ${id}` })), teammates: [],
      panels: [{ kind: 'terminal', title: 'T', rect: { id: 't', x: 0, y: 0, w: 1, h: 1 }, spec: { cwd: CWD, agent: 'claude' } }, ...['a', 'b', 'c'].map((id) => ({ kind: 'chat', title: id.toUpperCase(), rect: { id, x: 0, y: 0, w: 1, h: 1 }, chat: { cwd: CWD } }))],
      registry: { get: () => undefined, subscribe: () => () => undefined }, taskContextFor: () => undefined,
      rooms: { get: () => rooms, subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } } }
    } as unknown as OneEngine
    Object.assign(engine, { panelsRef: { current: engine.panels }, workItemsRef: { current: engine.workItems } })
    root = createRoot(document.getElementById('root') as HTMLElement)
    root.render(<Page />)
  },
  read: () => ({ floor: document.getElementById('about')?.textContent, bar, line })
} })
