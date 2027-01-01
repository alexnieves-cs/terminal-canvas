/* M1223. What a room's agents say to each other, on a page of its own: `verify-one-depth-room.cjs` drives it. */
import '../src/renderer/tokens.css'
import '../src/renderer/styles.css'
import '../src/renderer/one/one.css'
import '../src/renderer/one/room/room.css'
import { createRoot } from 'react-dom/client'
import { useSyncExternalStore, type JSX } from 'react'
import { Between } from '../src/renderer/one/room/Between'
import type { OneEngine } from '../src/renderer/one/contract'
import { ROOM_TEXT_MAX, type HandoverEvent, type Room } from '../src/shared/rooms'
import { READ_CLEAN } from '../src/renderer/one/room/words'
import { roomText } from '../src/shared/rooms/text'

const LONG = `The second click starts before the first is done, so two files are written.\n\n${'I tried it by hand and with a test, in two browsers, and it is the same in both. '.repeat(4)}\n\n\`\`\`ts\nawait lock.take()\n\`\`\`\n\nTHE END OF IT.`
/** Cut by the record, as it cuts. */
const OVER = roomText(`${'It goes on about the same thing for a long while. '.repeat(60)} NOT DONE: Safari still fails.`, ROOM_TEXT_MAX)
const change = { base: 'a'.repeat(40), content: '1'.repeat(32) }
const events: Record<string, unknown>[] = [
  ...Array.from({ length: 12 }, (_, i) => ({ kind: 'sent-back', by: 'you', words: `An older word, number ${i}` })),
  { kind: 'assigned', agent: 't:ada', by: 'lead' }, { kind: 'built', agent: 't:ada', change, said: 'Made it. {"verdict":"built"}' },
  { kind: 'built', agent: 't:ada', change, said: OVER },
  { kind: 'assigned', agent: 't:bo', by: 'lead' }, { kind: 'found', agent: 't:bo', change, findings: [LONG, 'The heading is missing.', '1. one\n2. two'], rules: [{ noteId: 'n', text: 'x', kept: false, how: 'y' }] },
  { kind: 'assigned', agent: 't:ada', by: 'lead' }, { kind: 'fixed', agent: 't:ada', change, said: LONG },
  { kind: 'assigned', agent: 't:bo', by: 'lead' }, { kind: 'held', agent: 't:bo', change, checks: [], required: [], said: 'I tried six ways. One is slow.' },
  { kind: 'assigned', agent: 't:cy', by: 'lead' }, { kind: 'read', agent: 't:cy', change, clean: true, said: 'Short and clear.' },
  { kind: 'read', agent: 't:cy', change, clean: true, said: READ_CLEAN }
]
let room = { id: 'r', name: 'R', goal: '', rule: 'ask', team: [], work: [], memory: [], handovers: [{ itemId: 'w', events: events.map((e, i) => ({ at: i + 1, ...e })) }] } as unknown as Room
const hear = new Set<() => void>()
Object.assign(window, { more: (words: string) => { const h = room.handovers[0]!; room = { ...room, handovers: [{ ...h, events: [...h.events, { kind: 'sent-back', by: 'you', words, at: 99 } as unknown as HandoverEvent] }] }; for (const l of hear) l() } })
function Page(): JSX.Element {
  const now = useSyncExternalStore((l) => { hear.add(l); return () => hear.delete(l) }, () => room)
  return <div data-eight="" data-eight-theme="light"><div className="room" style={{ inset: '0 auto auto 0', height: 'var(--tall, 620px)', width: 336, padding: 0, gridTemplate: '"talk" minmax(0, 1fr) / minmax(0, 1fr)' }}><Between engine={{} as OneEngine} room={now} name={(a) => ({ 't:ada': 'Ada', 't:bo': 'Bo', 't:cy': 'Cy' })[a as string] ?? a} title={() => 'The export'} act={async () => true} busy={false} go={() => {}} waiting={[]} onHand={() => {}} problem={null} /></div></div>
}
createRoot(document.getElementById('root') as HTMLElement).render(<Page />)
