import { readFileSync } from 'node:fs'
import { questionText, siteOf, type BrowserAct, type BrowserAnswer, type BrowserCommand, type BrowserQuestion } from '../shared/browser-agent'
import { isRecord } from '../shared/guards'
import { handoverOpen, handoverState, type Room } from '../shared/rooms'
import type { AgentSessionEvent, AgentSessionSnapshot, InterruptWhy } from '../shared/agent-session'
import { writeFileAtomic } from './atomic-file'
import type { BrowserEngine, BrowserEngineDeps } from './browser-engine'

/**
 * M1201. WHO MAY USE A BROWSER, AND WHEN IT ENDS.
 *
 * The engine keeps what a page may do. This keeps who is asking: an agent whose panel main started, working in a room
 * that is open, in a turn of its own, that nobody has stopped or taken over. All of it is read from main's own records
 * at the moment of the command, and again by the engine right before it touches the page.
 */

/** What a question is called on the agent's card. `approval-risk.ts` reads the name and always asks. */
export const BROWSER_ASK = 'Browser asks'

export interface BrowserDoorsDeps {
  on: () => boolean
  /** Every room of every workspace. */
  rooms: () => readonly Room[]
  agent: (panelId: string) => Pick<AgentSessionSnapshot, 'status' | 'withYou'> | undefined
  askExternal: (panelId: string, toolName: string, input: Record<string, unknown>, description: string, signal: AbortSignal, onDropped: () => void) => Promise<boolean>
  sitesFile: string
  every?: (ms: number, look: () => void) => () => void
  warn: (why: string) => void
}

export interface BrowserDoors {
  /** What the engine asks for. */
  rules: Pick<BrowserEngineDeps, 'sites' | 'allowSite' | 'heldBack' | 'ask'>
  start(engine: BrowserEngine): void
  run(panelId: string, command: BrowserCommand): Promise<BrowserAnswer>
  heard(event: AgentSessionEvent): void
  /**
   * This agent's turn is being stopped. Stop, or a limit it ran into, ends the page as well. A person who takes the
   * agent over, or sends it a correction, wants the page as it stands.
   */
  interrupted(panelId: string, why?: InterruptWhy): void
  /** The room this agent works in now. */
  roomOf(panelId: string): Room | undefined
  /** Take a site off a room's list. Connections to it are cut. */
  forbid(roomId: string, site: string): void
}

const SITES_MOST = 200

const WHY: Record<InterruptWhy, string> = {
  stop: 'the person stopped you', limit: 'you reached a limit on what you may use', correction: 'the person has something to tell you first',
  taken: 'the person has taken over. Wait until they hand it back'
}

/** The room an agent is at work in: lent out, it works where it was lent to. */
export function roomAtWork(rooms: readonly Room[], panelId: string): Room | undefined {
  return rooms.find((r) => r.team.some((s) => s.panelId === panelId && s.lentTo === undefined))
}

/** Everything it was made for is done. A room with nothing planned yet has not begun. */
const finished = (r: Room): boolean => r.plan.length > 0 && r.plan.every((w) => !handoverOpen(handoverState(r.handovers.find((h) => h.itemId === w.itemId))))

/** The sites a person allowed, by room. Its own file: a room can be sent to somebody else, and a yes must not go with it. */
function sitesIn(file: string, warn: (why: string) => void) {
  let known: Map<string, string[]> | null = null
  const all = (): Map<string, string[]> => {
    if (known !== null) return known
    known = new Map()
    let raw: unknown
    try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch (e) {
      // Unread is nothing allowed: the person is asked again, never the other way round.
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') warn(`the sites browsers may open could not be read: ${String(e)}`)
      return known
    }
    if (!isRecord(raw) || !isRecord(raw['rooms'])) return known
    for (const [room, list] of Object.entries(raw['rooms'])) {
      if (Array.isArray(list)) known.set(room, list.filter((s): s is string => typeof s === 'string' && siteOf(s) === s).slice(0, SITES_MOST))
    }
    return known
  }
  const keep = (room: string, sites: string[]): void => {
    const next = all()
    if (sites.length === 0) next.delete(room)
    else next.set(room, sites)
    try { writeFileAtomic(file, JSON.stringify({ rooms: Object.fromEntries(next) }, null, 2), { mode: 0o600 }) } catch (e) { warn(`the sites browsers may open could not be saved: ${String(e)}`) }
  }
  return { of: (room: string): readonly string[] => all().get(room) ?? [], keep }
}

export function createBrowserDoors(deps: BrowserDoorsDeps): BrowserDoors {
  const sites = sitesIn(deps.sitesFile, deps.warn)
  /** Told to stop, and its turn has not ended yet. */
  const stopped = new Map<string, string>()
  let engine: BrowserEngine | null = null
  let asked = 0
  let unwatch: (() => void) | null = null
  const every = deps.every ?? ((ms: number, look: () => void) => { const t = setInterval(look, ms); t.unref(); return () => clearInterval(t) })

  const roomOf = (panelId: string): Room | undefined => roomAtWork(deps.rooms(), panelId)
  /** Why its room gives it no browser. These end one that is open. */
  const shut = (panelId: string): string | null => {
    if (!deps.on()) return 'there is no browser for agents in this window'
    const room = roomOf(panelId)
    if (room === undefined) return 'only an agent working in a room has a browser'
    if (room.reviewed === false) return 'this room came from somebody else and nobody has looked at it yet'
    if (room.stopped !== undefined) return 'the person stopped this room'
    if (finished(room)) return 'the work in this room is finished'
    return null
  }
  const heldBack = (panelId: string): string | null => {
    const closed = shut(panelId)
    if (closed !== null) return closed
    const agent = deps.agent(panelId)
    if (agent === undefined) return 'this agent is not running'
    if (agent.withYou !== undefined) return 'the person has taken over. Wait until they hand it back'
    const why = stopped.get(panelId)
    if (why !== undefined) return why
    // A program an agent left behind does not get to go on using the page after it.
    if (agent.status !== 'streaming' && agent.status !== 'starting') return 'your turn is over'
    return null
  }

  /** A room is changed in many places and none of them tells main what it means, so while a page is open it is looked at. */
  const look = (): void => {
    const open = engine?.open() ?? []
    if (open.length === 0) { unwatch?.(); unwatch = null; return }
    for (const b of open) {
      const why = shut(b.panelId)
      if (why !== null || roomOf(b.panelId)?.id !== b.roomId) void engine?.stop(b.panelId, why ?? 'it moved to another room')
    }
  }

  return {
    rules: {
      sites: (roomId) => sites.of(roomId),
      allowSite: (roomId, site) => {
        const now = sites.of(roomId)
        if (now.includes(site) || siteOf(site) !== site) return
        // The oldest go first. A yes that is forgotten is asked for again.
        sites.keep(roomId, [...now, site].slice(-SITES_MOST))
      },
      heldBack,
      // A name of its own each time, so nothing that was allowed before can answer it (`brokerCardTool`'s rule).
      // The whole question is the input, in words: every card shows that in full, and draws fields as code.
      ask: async (from, question: BrowserQuestion, signal) => {
        let dropped = false
        const yes = await deps.askExternal(from.panelId, `${BROWSER_ASK} (request ${++asked})`, { description: questionText(question) }, questionText(question), signal, () => { dropped = true })
        return dropped ? 'dropped' : yes
      }
    },
    start: (e) => { engine = e },
    run: async (panelId, command) => {
      if (engine === null) return { ok: false, why: 'there is no browser for agents in this window' }
      const held = heldBack(panelId)
      if (held !== null) return { ok: false, why: held }
      const room = roomOf(panelId)
      if (room === undefined) return { ok: false, why: 'only an agent working in a room has a browser' }
      unwatch ??= every(250, look)
      // A look while one was being made saw nothing open and went home.
      return engine.run({ panelId, roomId: room.id }, command).finally(() => { if ((engine?.open().length ?? 0) > 0) unwatch ??= every(250, look) })
    },
    heard: (event) => {
      if (event.type !== 'status') return
      if (event.status !== 'streaming' && event.status !== 'starting') { stopped.delete(event.id); engine?.forgive(event.id) }
      if (event.status === 'exited' || event.status === 'disposed') void engine?.stop(event.id, 'the agent is gone')
    },
    interrupted: (panelId, why = 'stop') => {
      const said = WHY[why]
      stopped.set(panelId, said)
      if (why === 'stop' || why === 'limit') void engine?.stop(panelId, said)
    },
    roomOf,
    forbid: (roomId, site) => {
      sites.keep(roomId, sites.of(roomId).filter((s) => s !== site))
      engine?.limitsChanged(roomId)
    }
  }
}

/** What an agent was last given to do in its room, for the record: the newest report of its own, or its being assigned. */
export function itemOf(room: Room | undefined, panelId: string): string | undefined {
  // The lead names the agent and not its panel, because the panel may not be there yet.
  const seat = room?.team.find((s) => s.panelId === panelId)?.agentId
  let best: { at: number; itemId: string } | undefined
  for (const h of room?.handovers ?? []) for (const e of h.events) {
    const its = ('panelId' in e && e.panelId === panelId) || ('agent' in e && e.agent !== undefined && e.agent === seat && !('panelId' in e && e.panelId !== undefined))
    if (its && (best === undefined || e.at >= best.at)) best = { at: e.at, itemId: h.itemId }
  }
  return best?.itemId
}

/** What a browser did, as a row of the record. The picture is named, never copied in. */
export function actRow(act: BrowserAct, runId: string, itemId: string | undefined) {
  return {
    kind: 'event' as const, runId, at: act.at, event: 'tool' as const, source: 'agent' as const,
    title: act.what, detail: act.refused === undefined ? act.url : `${act.url}\n${act.refused}`.trim(),
    panelId: act.panelId, key: `browser:${act.roomId}`,
    ...(itemId === undefined ? {} : { itemId }), ...(act.picture === undefined ? {} : { paths: [act.picture] })
  }
}
