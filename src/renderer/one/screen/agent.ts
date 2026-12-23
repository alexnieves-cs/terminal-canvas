import { useEffect, useMemo, useState, useSyncExternalStore, type RefObject } from 'react'
import { markOf, type Job, type Mark } from '@renderer/eight'
import { agentIdOf, handoverOpen, handoverState, type Room } from '@shared/rooms'
import { chatRows, chatStateInput, chatHasRun } from '@renderer/chat/chat-model'
import { getChat, subscribeChat, type ChatState } from '@renderer/chat/chat-store'
import { panelName } from '@renderer/palette/panel-name'
import { isChatPanel, isTerminalPanel, type Panel } from '@renderer/panels/panels'
import { panelState } from '@renderer/panels/panel-state'
import { getAgentAsk, useAgentState } from '@renderer/session/agent-state-store'
import type { PanelSession } from '@renderer/session/panel-session'
import { supportRow } from '@shared/agent-support'
import type { OneEngine } from '../contract'
import { useRooms } from '../use-rooms'
import { lineOf, moments, type Moment } from './moments'

/** M1121. Everything a screen says about its agent, worked out once. */
export interface ScreenAgent {
  panel: Panel | undefined
  kind: 'terminal' | 'chat' | 'none'
  /** The id its shape is drawn from: the same one the room uses. */
  id: string
  name: string
  word: string
  mark: Mark
  line: string
  /** What it is: "Claude Code", or the program it runs. */
  tool: string
  moments: Moment[]
  /** A chat's folder, once main has it, and how many messages wait for it. */
  folder: string | undefined
  queued: number
  session: PanelSession | undefined
}

/** Enough for the few things a small screen has room for. A tool's answer is a turn of its own. */
const RECENT_TURNS = 14

const JOB: Partial<Record<string, Job>> = { building: 'build', fixing: 'fix', breaking: 'break', reading: 'read' }
/** Which job the rooms gave it, so checking is painted apart from building. */
export function jobOf(rooms: readonly Room[] | null, agentId: string): Job | undefined {
  for (const room of rooms ?? []) for (const h of room.handovers) {
    const s = handoverState(h)
    if (s.agent === agentId && handoverOpen(s)) return JOB[s.stage]
  }
  return undefined
}

/** How often a screen is drawn again while its agent works: one being read, one in a room, one shown still. */
export const PACE = { full: 100, live: 250, still: 3000 }

/** Is this on a window somebody can see? False costs nothing: whoever asks stops listening. */
export function useSeen(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false)
  const [awake, setAwake] = useState(() => !document.hidden)
  useEffect(() => {
    const el = ref.current
    if (el === null) return undefined
    const seen = new IntersectionObserver((entries) => setNear(entries[entries.length - 1]?.isIntersecting === true))
    seen.observe(el)
    const onHide = (): void => setAwake(!document.hidden)
    document.addEventListener('visibilitychange', onHide)
    return () => { seen.disconnect(); document.removeEventListener('visibilitychange', onHide) }
  }, [ref])
  return near && awake
}

/** A chat, at most every `pace` ms: thirty agents writing at once would otherwise draw their screens on every word. */
function useChatAt(id: string, pace: number | null): ChatState {
  const [chat, setChat] = useState(() => getChat(id))
  useEffect(() => {
    setChat(getChat(id))
    if (pace === null) return undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = subscribeChat(id, () => { timer ??= setTimeout(() => { timer = undefined; setChat(getChat(id)) }, pace) })
    return () => { off(); clearTimeout(timer) }
  }, [id, pace])
  return chat
}

/** What a person calls the program: "Claude Code", or the command as it is. */
function toolName(id: string | undefined): string {
  if (id === undefined) return 'terminal'
  const name = id.split('/').pop() ?? id
  return supportRow(name.replace(/^claude-code$/, 'claude').replace(/-(?:acp|app-server)$/, ''))?.label ?? name
}

const NEVER = (): (() => void) => () => {}

/** `pace: null` while nobody can see it. `recent` reads only the end of a long conversation. */
export function useScreenAgent(engine: OneEngine, panelId: string, pace: number | null, recent = false): ScreenAgent {
  const panel = engine.panels.find((p) => p.rect.id === panelId)
  const { registry } = engine
  // Not while nobody can see it: every agent's every start, end and message says so here.
  useSyncExternalStore(pace === null ? NEVER : registry.subscribe, registry.version)
  const session = registry.get(panelId)
  const chat = useChatAt(panelId, pace)
  const state = useAgentState(panelId)
  const rooms = useRooms(engine.rooms)
  const kind = panel === undefined ? 'none' : isChatPanel(panel) ? 'chat' : isTerminalPanel(panel) ? 'terminal' : 'none'
  const list = useMemo(() => (kind === 'chat' ? moments(chatRows(recent ? chat.turns.slice(-RECENT_TURNS) : chat.turns, chat.live)) : []), [kind, chat.turns, chat.live, recent])
  // The chat says whose it is; a profile's own list is written a moment later.
  const mate = panel !== undefined && isChatPanel(panel) ? panel.chat.teammateId : undefined
  const teammate = engine.teammates?.find((t) => (mate === undefined ? t.chats.includes(panelId) : t.id === mate))
  const id = agentIdOf({ teammateId: mate ?? teammate?.id, panelId }) ?? panelId
  const shown = kind === 'chat'
    ? panelState({ kind: 'chat', status: undefined, dormant: false, chat: chatStateInput(chat.snapshot, chatHasRun(chat)) }, undefined)
    : panelState({ kind: 'terminal', status: session?.status, dormant: session?.dormant ?? false }, state)
  const job = useMemo(() => jobOf(rooms, id), [rooms, id])
  return {
    panel, kind, id, session, moments: list, folder: chat.snapshot?.cwd, queued: chat.snapshot?.queued ?? 0,
    name: panel === undefined ? 'This agent' : teammate?.name ?? panelName(panel),
    tool: panel === undefined ? '' : isChatPanel(panel) ? toolName(chat.snapshot?.backend) : isTerminalPanel(panel) ? toolName(panel.spec.agent ?? panel.spec.command) : '',
    word: shown.word, mark: markOf(shown.tone, job),
    line: kind === 'chat' ? lineOf(list) : getAgentAsk(panelId) ?? ''
  }
}
