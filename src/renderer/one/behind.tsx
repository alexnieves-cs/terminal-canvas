import { useEffect, type JSX } from 'react'
import { useLab } from '@renderer/labs/useLabs'
import { takeSeen } from '@renderer/canvas/left-rooms'
import { notify } from '@renderer/shell/toast'
import { noteOptIn } from './agents/keep-ready'
import { openAt } from './open-at'
import type { OneEngine, PartProps, Place } from './contract'
import { useFloor } from './floor/use-floor'
import { deskFor, useDesk } from './lead/desk-for'
import LeadKeeper from './lead/keeper'
import RuleAccept from './proof/rule-accept'
import RoomRunner from './room/runner'
import VoicePart from './voice'
import { quickView } from './voice/view'
import { news, newsToast } from './behind-news'

/**
 * M1408. THE ROOMS WHILE THE CANVAS IS IN FRONT: what `OneZoom.tsx` mounts
 * beside its levels, without the levels. One of the two is mounted, never both,
 * and the runner waits for the one before it to finish what it had begun.
 *
 * `VoicePart` is here because it tells main that work goes on, which is what
 * makes a closed window hide instead of ending it.
 */
export default function Behind({ engine }: { engine: OneEngine }): JSX.Element {
  const optIn = useLab('agents')
  useEffect(() => noteOptIn(optIn), [optIn])
  return (
    <>
      <RoomRunner engine={engine} />
      <LeadKeeper engine={engine} />
      <RuleAccept engine={engine} />
      <VoicePart engine={engine} place={FLOOR} go={toRooms} shown={false} />
      <Waiting engine={engine} />
    </>
  )
}

const FLOOR: PartProps['place'] = { level: 'floor' }
/** Also from the menu bar's panel, which has a place in mind. */
const toRooms = (place: Place): void => { openAt(place); void window.canvas.settings.set('labs.oneZoom', true) }

/** Said once for each, in the whole run of the app: going back and forth, or to another workspace, must not say it again. */
const toldIn = new Map<string, Set<string>>()

function Waiting({ engine }: { engine: OneEngine }): null {
  const { rooms: floor, outside } = useFloor(engine)
  const desk = useDesk(deskFor(engine))
  const say = news(quickView({ floor, outside, desk, items: [], theme: 'light', contrast: false, titleOf: (id) => engine.workItems.find((w) => w.id === id)?.title }).waits)
  const key = say.map((w) => w.id).join('\n')
  useEffect(() => {
    if (floor === null) return
    const told = toldIn.get(engine.workspaceId) ?? new Set<string>()
    // Somebody who comes from the rooms has just seen what waits there.
    const toast = takeSeen() ? null : newsToast(say.filter((w) => !told.has(w.id)))
    // Only what waits now: what was dealt with may come to wait again, and that is news.
    toldIn.set(engine.workspaceId, new Set(say.map((w) => w.id)))
    if (toast !== null) notify({ ...toast, ms: 8000 })
  }, [key, floor === null, engine.workspaceId]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
