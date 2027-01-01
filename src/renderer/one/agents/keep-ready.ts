import { isChatPanel, type ChatPanel } from '@renderer/panels/panels'
import { backendOf, type AgentBackend } from '@shared/agent-backends'
import { busyWith, handoverOpen, handoverState, type AgentId, type HandoverState } from '@shared/rooms'
import type { EngineChoice } from '@shared/teammates'
import type { OneEngine } from '../contract'
import type { PlanWas, Ready } from '../room/run'
import { enginesNow, enginesSince } from './engines'
import { chosen, full, otherwise, ready, type Asked } from './ready'
import { noteWait, noWait } from './plan-waits'

/** `labs.agents`, from the part that is always drawn: the runner that asks is not a component. Until it has said so, nobody is called switched off. */
let optIn = true
export function noteOptIn(on: boolean): void { optIn = on }

type RunnerWork = OneEngine['workItemsRef']['current'][number]

/** Saved a moment ago and not yet read back. */
const MOVING = 5_000
/** Told to start, and not yet written down. Every room asks in the same moment, before any of them has given anything, and a commit may come first. */
const GIVEN = 10_000
/** One who was told so and then got nothing holds nobody else up for this long. */
const IDLE = 30_000
/** The runner asks every few seconds while work waits. A longer silence means it stopped asking, and somebody pressed Try again. */
const SILENCE = 10_000

/** Turns that met the end of a plan. For the window and not for a runner: another workspace on the screen makes a new one. */
const met = new Set<string>()
const told = new Map<string, { at: number; backend: AgentBackend }>()
/** Who waits in the middle of a turn for a plan to open, and when that was last so. */
const parked = new Map<string, number>()
/** A window nobody looks at may ask only once a minute. */
const PARKED = 180_000

interface ReadyHands {
  ready(teammateId: string, item: { id: string }, s: Pick<HandoverState, 'stage' | 'builders' | 'breakers' | 'readers'>): Ready
  full(teammateId: string, item: { id: string }, since: number): PlanWas | null
}

/**
 * M1253. What the window's rooms ask before they give an agent work, and when a turn of it failed. Where the plan is
 * used up and the agent may run on something else, it is changed here, once, with the reason in its profile.
 */
export function readyIn(live: { readonly current: OneEngine }): ReadyHands {
  const moving = new Set<string>(), refused = new Map<string, { since: number; seen: number; said: boolean }>()
  const mateOf = (id: string): Asked['mate'] | undefined => live.current.teammates?.find((t) => `t:${t.id}` === id)
  const chats = (): ChatPanel[] => live.current.panelsRef.current.filter(isChatPanel)
  /** What a conversation runs on, which is not always what was last chosen for its agent. */
  const runsOn = (p: ChatPanel | undefined): EngineChoice | undefined => (p === undefined ? undefined : { backend: backendOf(p.chat), ...(p.chat.agentOptions?.model === undefined ? {} : { model: p.chat.agentOptions.model }) })
  const seatOf = (id: string): string | undefined => (live.current.rooms.get() ?? []).flatMap((r) => r.team).find((x) => x.agentId === id && x.lentTo === undefined)?.panelId
  const runs = (id: string): EngineChoice => runsOn(chats().find((p) => p.rect.id === seatOf(id))) ?? mateOf(id)?.engine ?? {}
  /** The conversation it has in the folder of this work, which may not be the one it was last in. */
  const inWork = (id: string, item: RunnerWork | undefined): EngineChoice | undefined => {
    const events = (live.current.rooms.get() ?? []).flatMap((r) => r.handovers).find((h) => h.itemId === item?.id)?.events ?? []
    // Being given work says where the agent sat before it.
    const known = new Set([item?.panelId, ...events.flatMap((e) => (e.kind !== 'assigned' && 'panelId' in e ? [e.panelId] : []))])
    const folders = new Set(chats().filter((p) => known.has(p.rect.id)).map((p) => p.chat.cwd)), seat = seatOf(id)
    const mine = chats().filter((p) => `t:${p.chat.teammateId ?? ''}` === id && folders.has(p.chat.cwd))
    return runsOn(mine.find((p) => p.rect.id === seat) ?? mine[0])
  }
  const workOf = (itemId: string): RunnerWork | undefined => live.current.workItemsRef.current.find((i) => i.id === itemId)

  /** What the agents at work run on, those just told to start among them. Work that is stopped, blocked or waits for its own plan uses none. */
  function atWork(me: AgentId, now: number): AgentBackend[] {
    const busy = (live.current.rooms.get() ?? []).filter((r) => r.stopped === undefined).flatMap((room): AgentBackend[] => room.handovers.flatMap((h) => {
      const s = handoverState(h)
      return !handoverOpen(s) || s.blocked !== undefined || s.agent === undefined || s.agent === me || now - (parked.get(`${h.itemId}/${s.agent}`) ?? -Infinity) < PARKED ? [] : [backendOf(runs(s.agent))]
    }))
    return [...busy, ...[...told].flatMap(([id, t]) => (id !== me && now - t.at < GIVEN ? [t.backend] : []))]
  }

  /** On the agent as it is kept now: saving the window's copy whole would take back what you changed since. */
  async function move(asked: Asked): Promise<void> {
    const kept = (await window.canvas.teammate.list()).find((t) => t.id === asked.mate.id)
    const next = kept === undefined ? undefined : otherwise({ ...asked, mate: kept })
    if (next !== undefined) await window.canvas.teammate.save(next)
    await live.current.reloadTeammates()
  }

  return {
    ready(teammateId, { id: itemId }, s) {
      const now = Date.now(), me = `t:${teammateId}` as const, mate = mateOf(me)
      if (mate === undefined) return { kind: 'now' }
      const facts = enginesNow(now), wait: Ready = { kind: 'wait', until: now + MOVING, why: 'The agent programs are being asked what they can do' }
      // The first answer takes a few seconds after the window opens, and work given before it may have nowhere to go.
      if (facts === null) return wait
      const item = workOf(itemId)
      const goesOn = [...s.builders, ...s.breakers, ...s.readers].includes(me) ? inWork(me, item) : undefined
      const asked: Asked = { mate, item: { ...(item?.backend === undefined ? {} : { backend: item.backend }) }, ...(goesOn === undefined ? {} : { goesOn }), piece: { stage: s.stage, builders: s.builders.map((b) => inWork(b, item) ?? runs(b)) }, facts, optIn, busy: atWork(me, now), now }
      let answer = ready(asked)
      const key = `${itemId}/${me}`
      if (answer.kind === 'no') {
        // You may have just signed in. What was known may be minutes old, so each time it comes up the programs are asked again.
        const was = refused.get(key), since = was === undefined || (was.said && now - was.seen >= SILENCE) ? now : was.since
        const again = enginesSince(since, now)
        refused.set(key, { since, seen: now, said: again !== null })
        if (again === null) return wait
        answer = ready({ ...asked, facts: again })
      }
      if (answer.kind !== 'wait') {
        noWait(itemId, me)
        // One who has work in any room, a stopped one too, is asked but not given this.
        const has = (live.current.rooms.get() ?? []).some((r) => busyWith(r, me) !== undefined)
        if (answer.kind === 'now' && !has && now - (told.get(me)?.at ?? 0) >= IDLE) told.set(me, { at: now, backend: backendOf(goesOn ?? chosen(mate) ?? asked.item) })
        return answer
      }
      const { why, until } = answer
      if (otherwise(asked) === undefined) { noteWait({ itemId, agentId: me, why, until, at: now }); return answer }
      if (!moving.has(mate.id)) {
        moving.add(mate.id)
        // One that could not be saved is tried again at the next asking, and until then it waits like any other.
        void move(asked).catch(() => noteWait({ itemId, agentId: me, why, until, at: now })).finally(() => moving.delete(mate.id))
      }
      return { kind: 'wait', until: now + MOVING, why }
    },
    full(teammateId, { id: itemId }, since) {
      const now = Date.now(), me = `t:${teammateId}` as const, mate = mateOf(me), key = `${itemId}/${me}/${since}`
      if (mate === undefined) return null
      // What was known before it failed may be a few minutes old, and it is those minutes that matter.
      const facts = enginesSince(since, now)
      if (facts === null) return 'asking'
      const out = full(mate, inWork(me, workOf(itemId)) ?? runs(me), facts, now)
      if (out === null) { noWait(itemId, me); parked.delete(`${itemId}/${me}`); return met.has(key) ? 'open' : null }
      met.add(key)
      parked.set(`${itemId}/${me}`, now)
      noteWait({ itemId, agentId: me, why: out.why, until: out.until, at: now })
      return 'full'
    }
  }
}
