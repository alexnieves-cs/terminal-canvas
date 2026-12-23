import { useEffect, type JSX, type ReactNode } from 'react'
import { approvalHeadline } from '@renderer/chat/chat-model'
import type { PartProps, ScreenProps } from '../contract'
import type { ScreenAgent } from './agent'
import { MomentView } from './ChatWork'
import { TerminalPicture } from './TerminalPicture'

/**
 * An agent whose panel is off the covered canvas has never been on a screen,
 * and a terminal starts when it first is. This is a screen, so it starts here,
 * once somebody can see it: opening a room does not start what is scrolled away.
 */
export function useStarted(registry: PartProps['engine']['registry'], agent: ScreenAgent, seen: boolean): void {
  const rect = agent.panel?.rect
  const due = seen && agent.kind === 'terminal' && agent.session !== undefined && !agent.session.spawned && !agent.session.dormant
  useEffect(() => { if (due && rect !== undefined) registry.start(rect.id, { width: rect.w, height: rect.h }) }, [due, registry, rect])
}

/** What there is to see, or the sentence for why there is nothing. */
export function Contents({ engine, panelId, live, agent, height = 0 }: ScreenProps & { agent: ScreenAgent; height?: number }): JSX.Element {
  if (agent.kind === 'none') return <Nothing>This agent has no screen open.</Nothing>
  if (agent.kind === 'terminal') {
    if (agent.session === undefined || agent.session.dormant) return <Nothing>{agent.name} is asleep.</Nothing>
    if (agent.session.status.kind === 'error') return <Nothing>It could not start: {agent.session.status.message}</Nothing>
    return <TerminalPicture registry={engine.registry} panelId={panelId} live={live} label={`${agent.name}'s terminal, ${agent.word}${agent.line === '' ? '' : `. ${agent.line}`}`} />
  }
  const ask = engine.pendingApprovals.find((a) => a.id === panelId)
  if (agent.moments.length === 0 && ask === undefined) return <Nothing>{agent.name} has not done anything yet.</Nothing>
  // The newest is at the bottom and fits, its heading included; what is above it is cut by the edge.
  const lines = Math.max(0, Math.min(9, Math.floor((height - 80 - (ask === undefined ? 0 : 64)) / 18)))
  const says = ask !== undefined ? `asks: May I ${approvalHeadline(ask.toolName)}? ${ask.argument}` : agent.line
  return <div className="zv-work" aria-label={`${agent.name}'s work, ${agent.word}. ${says}`} role="img"><div>{agent.moments.slice(-5).map((m) => <MomentView key={m.id} moment={m} room={lines} />)}
    {ask !== undefined && <div className="zv-asks"><b>May I {approvalHeadline(ask.toolName)}?</b><span>{ask.argument}</span></div>}
  </div></div>
}

export function Nothing({ children }: { children: ReactNode }): JSX.Element { return <p className="zv-nothing">{children}</p> }
