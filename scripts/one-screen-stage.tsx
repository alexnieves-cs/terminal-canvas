/* M1121. A room's worth of agents with no app around them: the real registry,
   terminals and chat store, a fake bridge, and the real screens. Used by
   verify-one-screen-view.cjs. `window.stage` drives it. */
import '@xterm/xterm/css/xterm.css'
import { useState, useSyncExternalStore, type JSX } from 'react'
import { createRoot } from 'react-dom/client'
import '../src/renderer/fonts/fonts.css'
import '../src/renderer/eight'
import '../src/renderer/one/one.css'
import { createRegistry } from '../src/renderer/session/session-registry'
import { createSessionFactory } from '../src/renderer/terminal/session-factory'
import { terminalTheme } from '../src/renderer/terminal/themes'
import { applyChatEvent, clearChat, seedChat } from '../src/renderer/chat/chat-store'
import { applyAgentState } from '../src/renderer/session/agent-state-store'
import { AgentScreen } from '../src/renderer/one/screen'
import ScreenPart from '../src/renderer/one/screen'
import type { OneEngine, Place } from '../src/renderer/one/contract'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
const wrote: { panelId: string; data: string }[] = []
const resized: unknown[] = []
let lab = true
const labHeard: (() => void)[] = []
let emit: (c: Any) => void = () => {}
let end: (c: Any) => void = () => {}
;(window as Any).canvas = {
  settings: { list: async () => [{ id: 'labs.oneZoom', value: lab }], onChanged: (l: () => void) => { labHeard.push(l); return () => {} } },
  agentSession: {
    send: async () => 'sent',
    takeOver: async (id: string, now?: boolean) => { stage.took.push([id, now === true]); const withYou = { since: 1, state: 'stopping', ...(now ? {} : { busy: 'npm test' }) }; applyChatEvent({ id, type: 'with-you', withYou } as Any); return withYou },
    // It moves again the moment it has been given back.
    handBack: async (id: string) => { stage.gave.push(id); if (stage.refuses) throw new Error('no answer'); stage.identity = stage.itsOwn ?? stage.identity; applyChatEvent({ id, type: 'with-you', withYou: null }); return stage.back }
  },
  review: { identity: async () => { const now = stage.identity; await new Promise((r) => setTimeout(r, stage.gitTakes)); return now } },
  links: { open: async () => {} }
}
const registry = createRegistry({
  factory: createSessionFactory(),
  bridge: { pty: {
    create: async (s) => ({ panelId: s.panelId, pid: 1, command: 'claude', cwd: s.cwd, reattached: false }),
    write: async (r) => { wrote.push(r) }, resize: async (r) => { resized.push(r) }, kill: async () => {},
    onData: (l) => { emit = l; return () => {} }, onExit: (l) => { end = l; return () => {} }
  } }
})
const theme = new URLSearchParams(location.search).get('theme') === 'dark' ? 'dark' : 'light'
document.documentElement.dataset.theme = theme
registry.applyTerminalOptions({ theme: terminalTheme(theme) })

const names = ['Mara', 'Otto', 'Ines', 'Kit', 'Noor', 'Theo']
const panels: Any[] = []
const teammates: Any[] = []
const team: Any[] = []
const add = (id: string, chat: boolean, name: string): void => {
  const rect = { id, x: 0, y: 0, w: 720, h: 440 }
  if (chat) {
    panels.push({ rect, kind: 'chat', chat: { cwd: '/work/recipes' } })
    teammates.push({ id: `m-${id}`, name, chats: [id] })
    team.push({ agentId: `t:m-${id}`, panelId: id })
  } else {
    panels.push({ rect, title: name, spec: { panelId: id, cwd: '/work/recipes', args: [] } })
    team.push({ agentId: `p:${id}`, panelId: id })
    registry.ensure(id, { panelId: id, cwd: '/work/recipes', args: [] })
  }
}
const say = (id: string, turns: Any[], status = 'streaming', pending: Any[] = []): void => seedChat(id, {
  snapshot: { id, backend: 'claude', cwd: '/work/recipes', status, sessionId: 's', turns: 1, usage: {} as Any, pending, queued: 0, counters: {} as Any } as Any,
  turns
})
const rooms = [{ id: 'r', name: 'Recipes', goal: '', team, plan: [] as Any[], handovers: [] as Any[], memory: [], rule: 'ask', moves: [], createdAt: 0, rev: 0 }]
const client: Any = { load: async () => rooms, get: () => rooms, subscribe: () => () => {}, change: async (f: Any) => { const r = f(rooms); if (r.ok) rooms.splice(0, rooms.length, ...r.value); return r } }
let approvals: Any[] = []
let bump = (): void => {}

function Stage(): JSX.Element {
  const [, again] = useState(0)
  bump = () => again((n) => n + 1)
  const [place, go] = useState<Place>({ level: 'room', roomId: 'r' })
  const [shown, setShown] = useState(true)
  const [live, setLive] = useState(true)
  const [on, setOn] = useState(true)
  Object.assign(stage, { go, setShown, setLive, setOn })
  useSyncExternalStore(registry.subscribe, registry.version)
  const engine = {
    panels: [...panels], panelsRef: { current: panels }, workItems: [], workItemsRef: { current: [] }, taskMemberships: () => [], taskQueue: null, taskContextFor: () => null,
    patchWorkItem: () => {}, beginNewChat: () => {}, teammates, presetRows: [], pendingApprovals: approvals, registry, workspaceId: 'w', workspaceName: 'w', rooms: client,
    paletteActions: { startPanel: (id: string) => registry.wake(id), restartPanel: () => {}, answerApproval: (...a: unknown[]) => { stage.answered.push(a) } }
  } as unknown as OneEngine
  const cols = Math.ceil(Math.sqrt(panels.length))
  return (
    <div className="one" data-eight tabIndex={-1}>
      {on && (place.level === 'screen'
        ? <div style={{ position: 'absolute', inset: '56px 44px 40px' }}><ScreenPart engine={engine} place={place} go={go} shown={shown} /></div>
        : <div style={{ position: 'absolute', inset: 40, display: 'grid', gap: 22, gridTemplateColumns: `repeat(${cols}, 1fr)`, alignContent: 'center' }}>
            {panels.map((p) => <div key={p.rect.id} style={{ aspectRatio: '16/10', minWidth: 0 }}><AgentScreen engine={engine} panelId={p.rect.id} live={live} /></div>)}
          </div>)}
    </div>
  )
}

const stage: Any = {
  rooms, took: [], gave: [], back: { changed: [], told: false, waited: 0 }, identity: null, gitTakes: 30,
  registry, wrote, resized, answered: [], add, say, names,
  setLab: (on: boolean) => { lab = on; for (const l of labHeard) l() },
  data: (panelId: string, data: string) => emit({ panelId, data }),
  exit: (panelId: string) => end({ panelId, exitCode: 0 }),
  state: (id: string, s: Any) => applyAgentState(id, s), event: applyChatEvent, closeChat: clearChat,
  ask: (list: Any[]) => { approvals = list; bump() }, refresh: () => bump()
}
;(window as Any).stage = stage
// As main.tsx does: a terminal measured before its letters are there keeps the wrong cell.
void Promise.all([document.fonts.load('13px "Geist Mono"'), document.fonts.load('bold 13px "Geist Mono"')]).then(() => createRoot(document.getElementById('root') as HTMLElement).render(<Stage />))
