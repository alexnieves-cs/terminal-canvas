import { useSyncExternalStore } from 'react'
import type { HandedBack, WithYou } from '@shared/agent-session'
import type { AgentId } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { labOn } from '@renderer/labs/useLabs'
import { getChat, subscribeChat } from '@renderer/chat/chat-store'
import type { ReleaseAnswer } from '@renderer/session/hands'
import type { Registry } from '@renderer/session/session-registry'
import { began, ended, forget } from './tell-room'

/**
 * M1121. WHO HAS THE CONTROLS, for everything that draws an agent. The answer
 * lives where sending is decided: the session registry for a terminal, main for
 * a chat (M1122), because routines and workflows reach a chat without this
 * window. This is the window's one place to ask by panel, and to take and give.
 */
export type Hands = WithYou

const held = new Map<string, Hands>()
/** Chats this window has seen in a person's hands. */
const chats = new Set<string>()
/** The person's own terminals beside chats, and what ends each with its conversation. */
const own = new Map<string, { registry: Registry; off: () => void }>()
const listeners = new Set<() => void>()
const tell = (): void => { for (const l of [...listeners]) l() }
let watched: Registry | null = null

/** The registry can end it without us (the program ended, the panel closed), so it is read back on every change. */
let off = false
const look = (): void => {
  let changed = false
  for (const id of [...held.keys()]) if (!watched?.get(id)?.held) {
    held.delete(id)
    changed = true
    void ended(id, true).then((say) => say())
    forget(id)
  }
  if (changed) tell()
  // This window was turned off, and the current app has no way to hand back. Not over words that are
  // not sent yet: it goes back when they are, which the registry says.
  if (off && watched !== null) for (const id of [...held.keys()]) handBack(watched, id)
}
let watchingLab = false
function watchLab(): void {
  if (watchingLab) return
  watchingLab = true
  // `labOn` re-reads on the same event and answers a moment later, however long that takes.
  window.canvas.settings.onChanged(() => { void window.canvas.settings.list().then(() => setTimeout(() => {
    off = !labOn('oneZoom')
    look()
    if (!off) return
    for (const id of [...chats]) void handBackChat(id).catch(() => {})
    // Nothing else in the app can show these, and a program nobody can see is worse than one that ended.
    for (const id of [...own.keys()]) closeOwn(id)
  }, 50)) })
}
function watch(registry: Registry): void {
  watchLab()
  if (watched === registry) return
  watched = registry
  registry.subscribe(look)
}

export function takeOver(registry: Registry, panelId: string): boolean {
  watch(registry)
  if (!registry.hold(panelId)) return false
  held.set(panelId, { since: registry.get(panelId)?.held?.since ?? Date.now(), state: 'yours' })
  tell()
  return true
}

export function handBack(registry: Registry, panelId: string, options?: { anyway?: boolean }): ReleaseAnswer {
  // Watched and never typed into, whatever changed there was not the person.
  const touched = registry.get(panelId)?.held?.typed === true
  // Out of the list first: the registry says it was let go before it answers.
  const was = held.get(panelId)
  held.delete(panelId)
  const answer = registry.release(panelId, options)
  if (answer.kind === 'unsent') {
    if (was !== undefined) held.set(panelId, was)
    return answer
  }
  if (was !== undefined) {
    void ended(panelId, touched).then((say) => say())
    // `ended` has its start already. Left here, taking it over again before git answers would begin from none.
    forget(panelId)
    tell()
  }
  return answer
}

/** Whose work it is, for telling the room. */
export interface Whose { rooms: OneEngine['rooms']; id: AgentId; folder: string }

/** M1122. False when main does not have it. `now` does not wait for the command it is running. */
export async function takeOverChat(panelId: string, whose: Whose, now = false): Promise<boolean> {
  // It may come to rest long after the full screen was left, and what you change from then on is yours.
  if (getChat(panelId).snapshot?.withYou === undefined) forget(panelId)
  let stop: () => void = () => {}
  const look = (): void => {
    const state = getChat(panelId).snapshot?.withYou?.state
    if (state === 'yours' && whose.folder !== '') began(whose.rooms, panelId, whose.id, whose.folder)
    if (state !== 'stopping') stop()
  }
  const got = (await window.canvas.agentSession.takeOver(panelId, now)) !== null
  if (got) { stop = subscribeChat(panelId, look); look() }
  return got
}
/** Pressed twice, it is one handing back: the second would reach main first, and the room would never hear. */
const giving = new Map<string, Promise<HandedBack | null>>()
export function handBackChat(panelId: string): Promise<HandedBack | null> {
  const now = giving.get(panelId) ?? (async () => {
    // Read while it is still: the moment it has it again, its own changes would be told as yours.
    const say = await ended(panelId, getChat(panelId).snapshot?.withYou?.state === 'yours')
    const answer = await window.canvas.agentSession.handBack(panelId)
    chats.delete(panelId)
    if (answer !== null) void say()
    return answer
  })().finally(() => giving.delete(panelId))
  giving.set(panelId, now)
  return now
}

/** Has the person taken this agent over? For an event handler or a rule. `stopping`: a chat still finishing a command. */
export function handsOn(panelId: string): Hands | null {
  const chat = getChat(panelId).snapshot?.withYou
  if (chat === undefined) return held.get(panelId) ?? null
  // Seen, not only taken here: after a reload it is still theirs, and turning this off must still give it back.
  chats.add(panelId)
  watchLab()
  return chat
}
export function useHands(panelId: string): Hands | null {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    const stop = subscribeChat(panelId, l)
    return () => { listeners.delete(l); stop() }
  }, () => handsOn(panelId))
}

/**
 * M1122. The person's own terminal in a chat agent's folder. It is not a panel:
 * it is on nobody's canvas and in no layout. Handing back leaves it running as
 * it was, so a server started in it is not lost, and it is there next time. It
 * ends with the conversation, or with this window's switch.
 */
export const ownTerminal = (panelId: string): string => `hands-${panelId}`
export function openOwn(registry: Registry, panelId: string, cwd: string, box: { width: number; height: number }): void {
  const id = ownTerminal(panelId)
  if (registry.get(id) !== undefined) return
  registry.ensure(id, { panelId: id, cwd, args: [] })
  registry.start(id, box)
  own.set(panelId, { registry, off: subscribeChat(panelId, () => { if (getChat(panelId).snapshot === null) closeOwn(panelId) }) })
}
export function closeOwn(panelId: string): Promise<void> {
  const it = own.get(panelId)
  if (it === undefined) return Promise.resolve()
  own.delete(panelId)
  it.off()
  return it.registry.dispose(ownTerminal(panelId))
}
