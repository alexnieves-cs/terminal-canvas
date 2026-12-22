import { useEffect, useMemo, useRef, useState } from 'react'
import { BACKENDS, backendOf } from '@shared/agent-backends'
import { contextUsedPct } from '@shared/agent-session'
import type { CheckRecord } from '@shared/check-evidence'
import { acceptedTasks, holdsOf, pastAgent, type CheckLamp, type MovementAgent } from '@shared/movement/state'
import type { PersistedWorkItem } from '@shared/work-items'
import type { AgentRecord, AgentStatus } from '@shared/world-events'
import { chatStateInput } from '@renderer/chat/chat-model'
import { getChat, useChatsVersion } from '@renderer/chat/chat-store'
import { panelName } from '@renderer/palette/panel-name'
import { agentWord, panelState, type PanelStateWord } from '@renderer/panels/panel-state'
import { isChatPanel, isTerminalPanel, type Panel } from '@renderer/panels/panels'
import type { PanelStatus } from '@renderer/session/panel-session'
import { getAgentState, onAgentTransition } from '@renderer/session/agent-state-store'
import { getAgent, subscribeAgentWorld, useReplayAt, worldNow } from '@renderer/world/agent-world-store'

/**
 * M920. The crew: what the app already records about every agent in this
 * workspace, as the movement's own facts. Everything here is a READ of a store
 * that some other surface owns and shows, so the back of the window cannot say
 * a different thing from the front:
 *
 * - the state word and its colour are `panelState`, the rail's own;
 * - the beat is the agent feed's events of the last minute;
 * - plan steps are the task's own plan views, context the chat's meter, checks
 *   the task's bound check records, and an accepted task its merge record.
 *
 * Wound back (`useReplayAt`), an agent is only what the FEED recorded of that
 * moment. Its plan, context and checks have no history to read, so they are
 * absent rather than shown at today's value.
 */
export interface CrewInput {
  on: boolean
  panels: readonly Panel[]
  workItems: readonly PersistedWorkItem[]
  membersOf(item: PersistedWorkItem): readonly string[]
  stepsOf(itemId: string): readonly { id: string; tone: string }[]
  checksOf(itemId: string): readonly CheckRecord[] | null
  statusOf(id: string): PanelStatus | undefined
  dormantIds: ReadonlySet<string>
  teammateNameOf(id: string): string | undefined
}

export interface Crew { agents: MovementAgent[]; accepted: number; past: number | null }

/** The panels that can be an agent: a chat, or a terminal running an agent's own CLI. A plain shell is not one. */
export function agentPanels(panels: readonly Panel[]): Panel[] {
  // By id, never by array order: raising a panel moves it in the array, and a click must not reseat the watch.
  return panels.filter((p) => isChatPanel(p) || (isTerminalPanel(p) && p.spec.agent !== undefined))
    .sort((a, b) => a.rect.id.localeCompare(b.rect.id, 'en', { numeric: true }))
}

function toolOf(p: Panel): string {
  if (isChatPanel(p)) return BACKENDS[backendOf(p.chat)].label
  return isTerminalPanel(p) ? (p.spec.agent ?? 'shell').replace('-code', '') : ''
}

const LAMP: Partial<Record<CheckRecord['outcome'], CheckLamp>> = { passed: 'passed', failed: 'failed', running: 'running', stale: 'stale', unknown: 'stale' }

const FED: Record<AgentStatus, PanelStateWord> = {
  working: agentWord('busy'),
  thinking: agentWord('busy'),
  idle: agentWord('idle'),
  waiting_approval: agentWord('wants-you'),
  error: agentWord('exited')
}

const recentOf = (r: AgentRecord | undefined, now: number): number => (r === undefined ? 0 : r.events.filter((e) => e.ts > now - 60_000 && e.ts <= now + 1000).length)

/** Re-reads at most four times a second while the back is showing, and every few seconds so a beat slows when an agent goes quiet. */
function useTick(on: boolean): number {
  const [n, setN] = useState(0)
  const timer = useRef(0)
  useEffect(() => {
    if (!on) return
    const soon = (): void => { if (timer.current === 0) timer.current = window.setTimeout(() => { timer.current = 0; setN((v) => v + 1) }, 240) }
    const offs = [subscribeAgentWorld(soon), onAgentTransition(soon)]
    const slow = window.setInterval(soon, 5000)
    return () => { for (const off of offs) off(); window.clearInterval(slow); window.clearTimeout(timer.current); timer.current = 0 }
  }, [on])
  return n
}

export function useCrew(input: CrewInput): Crew {
  const { on, panels, workItems, membersOf, stepsOf, checksOf, statusOf, dormantIds, teammateNameOf } = input
  const tick = useTick(on)
  const chats = useChatsVersion()
  const past = useReplayAt()
  return useMemo(() => {
    void tick; void chats
    if (!on) return { agents: [], accepted: 0, past: null }
    const now = worldNow()
    // A task still open is what its agent is on; an accepted one is what it finished last.
    const taskOf = new Map<string, PersistedWorkItem>()
    const byAge = [...workItems].sort((a, b) => Number(a.merged === undefined) - Number(b.merged === undefined) || (a.merged?.at ?? 0) - (b.merged?.at ?? 0))
    for (const item of byAge) for (const id of new Set([...(item.panelId === undefined ? [] : [item.panelId]), ...membersOf(item)])) taskOf.set(id, item)

    const waits: { id: string; on: string }[] = []
    for (const item of workItems) {
      const steps = item.plan?.steps ?? []
      const done = new Set(stepsOf(item.id).filter((v) => v.tone === 'done').map((v) => v.id))
      for (const step of steps) for (const dep of step.dependsOn) {
        const owner = steps.find((x) => x.id === dep)?.owner
        if (step.owner !== undefined && owner !== undefined && !done.has(dep)) waits.push({ id: step.owner, on: owner })
      }
    }
    for (const p of panels) for (const link of p.links ?? []) if (link.automation?.kind === 'handoff' && link.automation.enabled) waits.push({ id: link.to, on: p.rect.id })

    const live = agentPanels(panels).map((p): MovementAgent => {
      const id = p.rect.id
      const chat = isChatPanel(p) ? getChat(id) : undefined
      const input = chat === undefined ? undefined : chatStateInput(chat.snapshot, chat.turns.length > 0)
      const said = panelState(isChatPanel(p)
        ? { kind: 'chat', status: undefined, dormant: false, ...(input === undefined ? {} : { chat: input }) }
        : { kind: 'terminal', status: statusOf(id), dormant: dormantIds.has(id) }, getAgentState(id))
      const item = taskOf.get(id)
      const meter = chat?.snapshot?.meter
      const used = meter?.context !== undefined && meter.window !== undefined && meter.window > 0 ? contextUsedPct(meter.context, meter.window) : null
      const steps = item === undefined ? [] : stepsOf(item.id)
      const checks = item === undefined ? null : checksOf(item.id)
      const lamps = newest(checks ?? []).flatMap((c) => { const state = LAMP[c.outcome]; return state === undefined ? [] : [{ label: c.command, state }] })
      return {
        id, tool: toolOf(p), tone: said.tone, word: said.word, recent: recentOf(getAgent(id), now),
        name: panelName(p, undefined, isChatPanel(p) && p.chat.teammateId !== undefined ? nameOpt(teammateNameOf(p.chat.teammateId)) : undefined),
        ...(item === undefined ? {} : { task: { id: item.id, title: item.title } }),
        ...(steps.length === 0 ? {} : { steps: { done: steps.filter((v) => v.tone === 'done').length, total: steps.length } }),
        ...(used === null ? {} : { contextLeft: 1 - used / 100 }),
        ...(lamps.length === 0 ? {} : { checks: lamps }),
        ...(item?.merged === undefined ? {} : { accepted: { into: item.merged.into, at: item.merged.at } })
      }
    })
    if (past !== null) {
      return {
        past, accepted: acceptedTasks(workItems, past),
        agents: live.map((a) => {
          const r = getAgent(a.id)
          return pastAgent(a, r === undefined ? { ...NOTHING, recent: 0 } : { ...FED[r.status], recent: recentOf(r, past) }, past)
        })
      }
    }
    const held = holdsOf(live, waits)
    return { past: null, accepted: acceptedTasks(workItems), agents: live.map((a) => { const by = held.get(a.id); return by === undefined ? a : { ...a, heldBy: by } }) }
  }, [on, panels, workItems, membersOf, stepsOf, checksOf, statusOf, dormantIds, teammateNameOf, tick, chats, past])
}

const NOTHING: PanelStateWord = { word: 'nothing recorded', tone: 'none' }
const nameOpt = (name: string | undefined): { teammateName: string } | undefined => (name === undefined ? undefined : { teammateName: name })

function newest(checks: readonly CheckRecord[]): CheckRecord[] {
  const by = new Map<string, CheckRecord>()
  for (const c of checks) if ((by.get(c.command)?.at ?? -1) < c.at) by.set(c.command, c)
  return [...by.values()].sort((a, b) => a.at - b.at)
}
