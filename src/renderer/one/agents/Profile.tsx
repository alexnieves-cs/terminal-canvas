import type { JSX, ReactNode } from 'react'
import { AgentShape, Button, Chip, Sheet } from '@renderer/eight'
import { getChat, useChatsVersion } from '@renderer/chat/chat-store'
import { isChatPanel } from '@renderer/panels/panels'
import { backendOf } from '@shared/agent-backends'
import { factsOf } from '@shared/agent-choice'
import type { AgentId } from '@shared/rooms'
import type { PartProps } from '../contract'
import { says, UNKNOWN_AGENT, UNKNOWN_TASK } from '../floor/facts'
import { useFloor } from '../floor/use-floor'
import { useRooms } from '../use-rooms'
import { PlanLines, RunsOn } from './Engine'
import { useEngines } from './engines'
import { goodAt, nowOf, recordOf, roomsOf, spentOf } from './record'
import { costWords, engineWords, when } from './words'

/** The last pieces of work shown. The rest are in the rooms. */
const LAST = 6

const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

function Part({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return <section aria-label={title}><h3>{title}</h3>{children}</section>
}
/** One number out of another, with both of them said. */
function Count({ n, of, words, none }: { n: number; of: number; words: string; none: string }): JSX.Element {
  return <li>{of === 0 ? <><b className="one-agent__none">None yet</b><span>{none}</span></> : <><b>{n}<i> of {of}</i></b><span>{words}</span></>}</li>
}

/**
 * M1252. ONE AGENT: who it is, what it is at, what it has done and what it runs on.
 * Everything here was recorded by the app or said by a service. Where nobody said, it says that.
 */
export function Profile({ engine, id, go, onClose }: Pick<PartProps, 'engine' | 'go'> & { id: AgentId; onClose: () => void }): JSX.Element {
  const rooms = useRooms(engine.rooms) ?? []
  const floor = useFloor(engine).rooms ?? []
  const engines = useEngines()
  useChatsVersion()
  const now = Date.now(), at = nowOf(rooms, id), record = recordOf(rooms, id)
  const mate = id.startsWith('t:') ? engine.teammates?.find((t) => t.id === id.slice(2)) : undefined
  const face = floor.find((r) => r.id === at.roomId)?.agents.find((a) => a.id === id) ?? floor.flatMap((r) => r.agents).find((a) => a.id === id)
  const name = mate?.name ?? face?.name ?? UNKNOWN_AGENT
  const panelId = at.panelId ?? face?.panelId ?? (id.startsWith('p:') ? id.slice(2) : undefined)
  const panel = engine.panels.find((p) => p.rect.id === panelId)
  const chat = panel !== undefined && isChatPanel(panel) ? panel.chat : undefined
  const backend = mate !== undefined ? backendOf(mate.engine ?? {}) : backendOf(chat ?? {})
  const panels = [...new Set([...record.panels, ...(mate?.chats ?? [])])]
  const spent = spentOf(panels, (p) => { const c = getChat(p); return c.snapshot === null && c.meta === undefined ? 'unknown' : c.snapshot?.meter?.spentUsd ?? c.snapshot?.costUsd ?? c.meta?.costUsd })
  const title = (itemId: string): string => engine.workItems.find((w) => w.id === itemId)?.title ?? UNKNOWN_TASK
  const to = (place: Parameters<typeof go>[0]): void => { onClose(); go(place) }
  return (
    <Sheet modal wide title={name} className="one-agent" onClose={onClose}>
      <div className="one-agent__top">
        <AgentShape id={id} name={name === UNKNOWN_AGENT ? '?' : name} mark={face?.mark ?? 'idle'} size={104} />
        <div>
          <p className="one-agent__doing">{face === undefined ? 'It is in no room now' : upper(says(face))}</p>
          <p>{goodAt(record)}</p>
          <div className="one-agent__rooms">
            {roomsOf(rooms, id).map((r) => <Chip key={r.id} onClick={() => to({ level: 'room', roomId: r.id })}>{r.name}{r.lent ? ', away from it now' : ''}</Chip>)}
          </div>
        </div>
        {at.roomId !== undefined && panel !== undefined && panelId !== undefined && <Button look="main" onClick={() => to({ level: 'screen', roomId: at.roomId as string, panelId })}>See its screen</Button>}
      </div>
      {/* Three times nothing says no more than the line above does. */}
      {record.built.judged + record.broke.goes + record.read.goes > 0 && <ul className="one-agent__counts" aria-label="Its record">
        <Count n={record.built.held} of={record.built.judged} words="pieces it built held the first time" none="Nothing it built has been judged" />
        <Count n={record.broke.found} of={record.broke.goes} words="tries at breaking found a fault" none="It has not tried to break anything" />
        <Count n={record.read.back} of={record.read.goes} words="cold reads sent the work back" none="It has read nothing cold" />
      </ul>}
      <div className="one-agent__two">
        <div>
          <Part title="Runs on">
            {mate !== undefined
              ? <RunsOn engine={engine} mate={mate} engines={engines} {...(at.itemId === undefined || chat === undefined ? {} : { inHand: { ...(chat.backend === undefined ? {} : { backend: chat.backend }), ...(panelId === undefined || getChat(panelId).turns[0] === undefined ? {} : { startedAt: getChat(panelId).turns[0]!.at }) } })} />
              : <p>{chat === undefined ? 'This is not an agent the app starts, so there is nothing to choose.' : `${engineWords(chat, engines.facts ?? [])}. It is one conversation, and a conversation stays on what it began with.`}</p>}
          </Part>
          {(mate !== undefined || chat !== undefined) && <Part title="Your plan"><PlanLines facts={factsOf(engines.facts ?? [], backend)} backend={backend} engines={engines} now={now} /></Part>}
          <Part title="What it has cost"><p>{costWords(spent, backend)}.</p></Part>
        </div>
        <Part title="Last pieces of work">
          {record.pieces.length === 0 ? <p>None yet.</p> : (
            <ul className="one-agent__pieces">
              {record.pieces.slice(0, LAST).map((p) => (
                <li key={`${p.did} ${p.itemId}`}>
                  <button type="button" onClick={() => to({ level: 'proof', roomId: p.roomId, itemId: p.itemId })}>
                    <b dir="auto">{title(p.itemId)}</b>
                    <span>{p.words}{p.accepted && p.did === 'built' ? '. Accepted' : ''}</span>
                    <small>{when(p.at, now)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Part>
      </div>
    </Sheet>
  )
}
