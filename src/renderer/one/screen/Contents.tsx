import { useEffect, type JSX, type ReactNode } from 'react'
import { approvalHeadline } from '@renderer/chat/chat-model'
import type { PartProps, ScreenProps } from '../contract'
import type { ScreenAgent } from './agent'
import { MomentView } from './ChatWork'
import { TerminalPicture } from './TerminalPicture'

/**
 * An agent whose panel is off the covered canvas has never been on a screen,
 * and a terminal starts when it first is. This is a screen, so it starts here.
 */
export function useStarted(registry: PartProps['engine']['registry'], agent: ScreenAgent): void {
  const rect = agent.panel?.rect
  const due = agent.kind === 'terminal' && agent.session !== undefined && !agent.session.spawned && !agent.session.dormant
  useEffect(() => { if (due && rect !== undefined) registry.start(rect.id, { width: rect.w, height: rect.h }) }, [due, registry, rect])
}

/** What there is to see, or the sentence for why there is nothing. */
export function Contents({ engine, panelId, live, agent }: ScreenProps & { agent: ScreenAgent }): JSX.Element {
  if (agent.kind === 'none') return <Nothing>This agent has no screen open.</Nothing>
  if (agent.kind === 'terminal') {
    if (agent.session === undefined || agent.session.dormant) return <Nothing>{agent.name} is asleep.</Nothing>
    if (agent.session.status.kind === 'error') return <Nothing>It could not start: {agent.session.status.message}</Nothing>
    return <TerminalPicture registry={engine.registry} panelId={panelId} live={live} label={`${agent.name}'s terminal, ${agent.word}`} />
  }
  const ask = engine.pendingApprovals.find((a) => a.id === panelId)
  if (agent.moments.length === 0 && ask === undefined) return <Nothing>{agent.name} has not done anything yet.</Nothing>
  // The newest is at the bottom and always whole; what is above it is cut by the edge.
  return <div className="zv-work" aria-label={`${agent.name}'s work, ${agent.word}`} role="img"><div>{agent.moments.slice(-5).map((m) => <MomentView key={m.id} moment={m} room={9} />)}
    {ask !== undefined && <div className="zv-asks"><b>May I {approvalHeadline(ask.toolName)}?</b><span>{ask.argument}</span></div>}
  </div></div>
}

export function Nothing({ children }: { children: ReactNode }): JSX.Element { return <p className="zv-nothing">{children}</p> }
