/**
 * M1112. One room with made-up work in it, to look at and to test by hand:
 * `npm run dev:web`, then /one-room/. Not in the published site. The room, its
 * record and its verbs are the app's own; only the agents' words are written here.
 *
 *   ?scene=busy|brought|asks|stuck|stopped|nine|empty|learned   &theme=light|dark
 */
import '../install-bridge'
import '@renderer/tokens.css'
import '@renderer/styles.css'
import { useMemo, useState, type JSX } from 'react'
import { createRoot } from 'react-dom/client'
import { Ground, type GroundLight } from '@renderer/eight'
import '@renderer/one/one.css'
import RoomPart from '@renderer/one/room'
import type { OneEngine, Place } from '@renderer/one/contract'
import { seedChat } from '@renderer/chat/chat-store'
import { makeChatPanel } from '@renderer/panels/panels'
import { createRoomsClient } from '@renderer/rooms/rooms-client'
import { makeMove, newRoom, recordHandover, saveRooms, type HandoverEvent, type Room, type RoomAct, type RoomResult } from '@shared/rooms'
import type { ContentBlock, TranscriptTurn } from '@shared/transcript'
import type { AgentSessionSnapshot } from '@shared/agent-session'

const ask = new URLSearchParams(location.search)
const scene = ask.get('scene') ?? 'busy'
const NAMES = scene === 'nine' ? ['Ada', 'Bram', 'Cleo', 'Dov', 'Edda', 'Finn', 'Gus', 'Hugo', 'Iris'] : ['Ada', 'Bram', 'Cleo', 'Dov']
const TASKS = ['Export recipes to CSV', 'Search that forgives typos', 'Faster first load', 'Keyboard path through the editor', 'Remember the last filter', 'Print view for recipes', 'Empty search says what to try', 'Undo for a deleted recipe', 'Share a recipe by link']
const must = <T,>(r: RoomResult<T>): T => { if (!r.ok) throw new Error(r.reason); return r.value }
const agent = (i: number): string => `t:${NAMES[i]!.toLowerCase()}`
const change = (n: number): { base: string; content: string } => ({ base: 'a'.repeat(40), content: String(n).repeat(32) })

let clock = Date.now() - 40 * 60_000
const tick = (): number => (clock += 20_000)
let rooms: Room[] = [must(newRoom({ id: 'web', name: 'Web app', goal: 'Members can take their recipes with them', at: tick() }))]
let moves = 0
const move = (act: RoomAct): void => { rooms = must(makeMove(rooms, act, { id: `m${(moves += 1)}`, at: tick(), by: 'you' })) }
const say = (task: number, event: Record<string, unknown>): void => { rooms = [must(recordHandover(rooms[0]!, `w${task}`, { at: tick(), ...event } as HandoverEvent, []))] }
const give = (task: number, who: number): void => { say(task, { kind: 'assigned', agent: agent(who), by: 'lead' }) }
const checked = (n: number): Record<string, unknown> => { const at = tick(); return { key: `k${n}`, panelId: `check${n}`, command: 'npm test', exitCode: 0, startedAt: at, at: at + 1, tested: change(n), change: change(n) } }

if (scene !== 'brought') move({ kind: 'rule', roomId: 'web', rule: 'ask-risky' })
if (scene !== 'empty') {
  move({ kind: 'plan', roomId: 'web', work: TASKS.map((_, i) => ({ itemId: `w${i}` })) })
  for (const [i, text] of ['A failing test first, then the fix', 'Copy changes need no second look'].entries()) move({ kind: 'remember', roomId: 'web', note: { id: `n${i}`, text, by: 'you', at: tick() } })
  NAMES.forEach((_, i) => move({ kind: 'hire', roomId: 'web', agentId: agent(i), panelId: `p${i}` }))
  give(0, 0)
  say(0, { kind: 'built', agent: agent(0), change: change(1), said: 'Members can export their recipes. Names with commas stay in **one cell**.' })
  give(0, 1)
  say(0, { kind: 'found', agent: agent(1), change: change(1), findings: ['Two clicks in a row run it twice. `export.double.test.ts` shows it.'] })
  give(0, 0)
  if (scene === 'stuck') {
    for (let n = 2; n < 4; n += 1) { say(0, { kind: 'fixed', agent: agent(0), change: change(n), said: 'The button waits for the first one now.' }); give(0, 1); say(0, { kind: 'found', agent: agent(1), change: change(n), findings: ['Two clicks in a row still run it twice when the first one fails.'] }); if (n < 3) give(0, 0) }
  } else {
    say(0, { kind: 'fixed', agent: agent(0), change: change(2), said: 'Fixed, and I wrote a test for it. Again, please.' })
    give(0, 1)
    say(0, { kind: 'held', agent: agent(1), change: change(2), checks: [checked(2)], required: ['npm test'] })
    give(0, 2)
    say(0, { kind: 'read', agent: agent(2), change: change(2), clean: true, said: 'It does what was asked and nothing else.' })
    if (scene === 'busy') give(1, 2)
  }
  NAMES.forEach((_, i) => { if (!rooms[0]!.handovers.some((h) => h.itemId === `w${i + 1}`) && !(scene === 'busy' && i === 2) && !(scene === 'stuck' && i > 1) && !(scene === 'learned' && i === 0)) give(i + 2 > 9 ? i : i + 1 === 1 ? 4 : i + 1, i) })
}
if (scene === 'learned') {
  // Sent back once, and two rules that have been about: one that came up in a check, one nobody has needed for a month.
  say(0, { kind: 'sent-back', by: 'you', words: 'The file opens with the newest recipe last. Lists in this app always start with the newest, and I say this every time.' })
  give(0, 0)
  say(0, { kind: 'fixed', agent: agent(0), change: change(3), said: 'Newest first now.', rule: 'Show every list with the newest item first.' })
  const room = rooms[0]!, day = 86_400_000, old = Date.now() - 45 * day
  move({ kind: 'remember', roomId: 'web', note: { id: 'nl', text: 'Two clicks in a row ran the export twice.', by: agent(1) as `t:${string}`, at: tick() } })
  rooms = [{ ...rooms[0]!, memory: rooms[0]!.memory.map((n) => (n.id === 'n0' ? { ...n, at: old, taught: { key: 'w9/1', itemId: 'w1', by: 'you' as const, at: old, words: 'There is no test that shows this was ever broken.' } } : n.id === 'n1' ? { ...n, at: old } : n)),
    told: ['n0', 'n1'].flatMap((noteId) => TASKS.slice(1, 7).map((_, i) => ({ noteId, code: noteId, agent: agent(i % 3) as `t:${string}`, itemId: `w${i + 1}`, at: old + (i + 1) * day }))),
    handovers: room.handovers.map((h) => ({ ...h, events: h.events.map((e) => (e.kind === 'held' ? { ...e, rules: [{ noteId: 'n0', text: 'A failing test first, then the fix', kept: true, how: 'The first commit is the test, and it fails without the second.' }] } : e)) })) }]
}
if (scene === 'stopped') rooms = [{ ...rooms[0]!, stopped: clock }]
let stored = rooms
const client = createRoomsClient({ list: async () => structuredClone(stored), save: async (_w, save) => { const a = saveRooms(stored, save); if (a.kind === 'saved') stored = a.rooms; return a } }, 'web')
/** Somebody else changes the room while you look at it: another window, or the lead. */
Object.assign(window, { elsewhere: async (act: RoomAct): Promise<boolean> => (await client.change((rs) => makeMove(rs, act, { id: crypto.randomUUID(), at: Date.now(), by: 'you' }))).ok })

const DOING: ContentBlock[][] = [
  [{ type: 'text', text: 'Writing down what should happen when there is nothing to export.' }],
  [{ type: 'text', text: 'I want to see my test fail first.' }, { type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'npm test -- search.typos' } }],
  [{ type: 'text', text: 'The first load reads every picture. I will read only those on the screen.' }],
  [{ type: 'tool_use', id: 'd', name: 'Edit', input: { file_path: 'src/editor/keys.ts', old_string: "if (e.key === 'Tab') return", new_string: "if (e.key === 'Tab') return focusNext(e.shiftKey)" } }]
]
NAMES.forEach((name, i) => {
  const cwd = `/work/web-${name.toLowerCase()}`
  const turns: TranscriptTurn[] = [{ id: 'u', role: 'user', at: clock, blocks: [{ type: 'text', text: ['An empty list still gives a file with its headings.', 'One wrong letter should still find it.', 'It takes four seconds on a phone. One would be good.', 'I want to edit without the mouse.'][i % 4]! }] }, { id: 'a', role: 'assistant', at: clock + 1, blocks: DOING[i % 4]! }] as TranscriptTurn[]
  const pending = scene === 'asks' && i === 1 ? [{ requestId: 'r1', toolName: 'Bash', input: { command: 'rm -rf node_modules && npm ci' }, at: clock }] : scene === 'asks' && i === 3 ? [{ requestId: 'q1', toolName: 'AskUserQuestion', input: { questions: [{ question: 'Should Escape close the editor, or only leave the field?' }] }, at: clock }] : []
  seedChat(`p${i}`, { snapshot: { id: `p${i}`, status: scene === 'stopped' ? 'ready' : 'streaming', cwd, pending, queued: 0 } as unknown as AgentSessionSnapshot, turns })
})

const panels = scene === 'empty' ? [] : NAMES.map((name, i) => makeChatPanel(`p${i}`, { x: 0, y: 0 }, i, { cwd: `/work/web-${name.toLowerCase()}`, sessionId: `s${i}`, teammateId: name.toLowerCase() }))
const none = (): (() => void) => () => {}
const engine = {
  panels, panelsRef: { current: panels }, taskMemberships: [], taskQueue: [], presetRows: [], pendingApprovals: [], workItems: TASKS.map((title, i) => ({ id: `w${i}`, title, panelIds: [], panelId: `none${i}` })), workItemsRef: { current: [] },
  teammates: NAMES.map((name, i) => ({ id: name.toLowerCase(), name, brief: '', skills: [], chats: [`p${i}`], places: ['/work/web'] })), workspaceId: 'web', workspaceName: 'Web', rooms: client,
  registry: { subscribe: none, get: () => undefined, version: () => 0, asking: () => false }
} as unknown as OneEngine

function Page(): JSX.Element {
  const [place, setPlace] = useState<Place>({ level: 'room', roomId: 'web' })
  const lights = useMemo((): GroundLight[] => [{ id: 'a', x: innerWidth * 0.35, y: innerHeight * 0.35, state: 'build', radius: 420, weight: 0.7 }, { id: 'b', x: innerWidth * 0.65, y: innerHeight * 0.7, state: scene === 'busy' ? 'build' : 'check', radius: 380, weight: 0.6 }], [])
  return (
    <div className="one" data-eight data-level={place.level}>
      <Ground lights={lights} />
      <main className="one__stage">
        {place.level === 'room' ? <RoomPart engine={engine} place={place} go={setPlace} shown /> : <button type="button" onClick={() => setPlace({ level: 'room', roomId: 'web' })}>{JSON.stringify(place)}</button>}
      </main>
    </div>
  )
}

document.head.append(Object.assign(document.createElement('style'), { textContent: '.tc-demo-strip { display: none !important }' }))
document.documentElement.dataset.theme = ask.get('theme') === 'dark' ? 'dark' : 'light'
void client.load().then(() => createRoot(document.getElementById('root')!).render(<Page />))
