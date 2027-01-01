import type { JSX } from 'react'
import { AgentShape, Button, type Mark } from '@renderer/eight'
import { getChat } from '@renderer/chat/chat-store'
import { AgentScreen } from '../screen'
import { YoursTiles } from '../yours'
import type { InRoom } from './shared'
import { doingOf, type SeatView } from './view'

const MARK: Record<SeatView['tone'], Mark> = { work: 'build', check: 'check', need: 'need', idle: 'idle' }

/** As many columns as keep every screen as large as it can be. */
const columns = (n: number): number => (n <= 1 ? 1 : n <= 4 ? 2 : 3)

/** The agents' screens. Those with nothing to show yet stand under them, so no frame is ever empty. */
export function Team({ engine, room, name, title, busy, go, seats, shown, onHand }: InRoom & { seats: readonly SeatView[]; shown: boolean; onHand: (itemId: string) => void }): JSX.Element {
  const open = new Set(engine.panels.map((p) => p.rect.id))
  const on = seats.filter((s) => s.panelId !== undefined && open.has(s.panelId) && s.job !== 'away')
  const off = seats.filter((s) => !on.includes(s))
  return (
    <section className="room__team" aria-label="The agents">
      {on.length > 0 && (
        <ul className="room__screens" data-many={on.length > 4 || undefined} style={{ '--z-room-cols': columns(on.length), '--z-room-rows': Math.ceil(on.length / columns(on.length)), '--z-room-row': Math.min(on.length, 4) } as React.CSSProperties}>
          {on.map((s) => {
            const panelId = s.panelId as string, see = (): void => go({ level: 'screen', roomId: room.id, panelId })
            return (
              <li key={s.agentId} data-tone={s.tone} data-screen-of={panelId}>
                {/* The name below is the button. This is the same way in for a pointer, so it is not said twice. */}
                <div className="room__screen" onClick={see}><AgentScreen engine={engine} panelId={panelId} live={shown} /></div>
                <div className="room__who">
                  <AgentShape id={s.agentId} name={name(s.agentId)} mark={MARK[s.tone]} word={s.job} size={42} />
                  <button type="button" onClick={see}>
                    <span><b>{name(s.agentId)}</b> {s.job}</span>
                    <small>{s.itemId === undefined ? 'Nothing in hand' : (s.job === 'stopped' ? undefined : doingOf(getChat(panelId))) ?? title(s.itemId)}</small>
                  </button>
                  {s.itemId !== undefined && <Button look="quiet" disabled={busy} aria-label={`Hand over “${title(s.itemId)}”`} onClick={() => onHand(s.itemId as string)}>Hand over</Button>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {off.length > 0 && (
        <ul className="room__rest" aria-label="Not at work">
          {off.map((s) => (
            <li key={s.agentId}>
              <AgentShape id={s.agentId} name={name(s.agentId)} mark={MARK[s.tone]} word={s.job} size={42} away={s.job === 'away'} />
              <span><b>{name(s.agentId)}</b><small>{s.job === 'away' ? 'Working in another room' : s.itemId === undefined ? 'Ready' : 'Starting'}</small></span>
            </li>
          ))}
        </ul>
      )}
      {seats.length === 0 && <p className="room__nobody">Nobody works here yet. The lead hires a team when the plan starts.</p>}
      <YoursTiles engine={engine} room={room} go={go} shown={shown} />
    </section>
  )
}
