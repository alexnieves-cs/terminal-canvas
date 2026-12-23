import type { JSX } from 'react'
import { AgentShape, Sheet } from '@renderer/eight'
import type { Room } from '@shared/rooms'
import { giveTo, takersOf } from './acts'
import type { InRoom } from './shared'

/** Who does what, changed by you. Those who may not have it are here too, with the reason, so nobody is missing without a word. */
export function HandOver({ engine, room, rooms, name, title, act, busy, itemId, onClose }: InRoom & { rooms: readonly Room[]; itemId: string; onClose: () => void }): JSX.Element {
  return (
    <Sheet title="Give it to" modal onClose={onClose}>
      <p className="room__hand">{title(itemId)}</p>
      <ul className="room__takers">
        {takersOf(rooms, room, itemId).map((t) => (
          <li key={t.agentId}>
            <button type="button" disabled={busy || t.no !== undefined} onClick={() => { void act(giveTo(engine, room.id, itemId, t.agentId)).then((ok) => { if (ok) onClose() }) }}>
              <AgentShape id={t.agentId} name={name(t.agentId)} mark="idle" size={42} />
              <span><b>{name(t.agentId)}</b>{t.no !== undefined && <small>{t.no}</small>}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
