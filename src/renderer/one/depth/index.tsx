import { useLayoutEffect, useRef, useSyncExternalStore, type JSX } from 'react'
import { Choice } from '@renderer/eight'
import type { PartProps } from '../contract'
import { depthsHere, onDepthsHere, setEverything } from './Depth'
import { DEPTH_WORDS, DEPTHS, useAllDepths, type DepthName } from './store'

export { Depth, setEverything, type ComingAt, type DepthHandle, type DepthProps, type Form } from './Depth'
export { ChangeDepth, PlanDepth, RunDepth, WordsDepth, WholeChange } from './kinds'
export { readPatch, type ChangeFile } from './change'
export { type PlanStep } from './forms'
export { DepthRoom, useDepthRoom, type DepthName } from './store'

/** M1402. Narrow, Settings is in this corner (settings.css). Each thing still has its own marks. */
const narrow = matchMedia('(max-width: 1000px)')
const onNarrow = (l: () => void): (() => void) => { narrow.addEventListener('change', l); return () => narrow.removeEventListener('change', l) }

/** M1220. Everything in the room at one depth. There while there is something in it that has depths. */
export default function DepthPart({ place }: PartProps): JSX.Element | null {
  const room = place.level === 'floor' ? '' : place.roomId
  const some = useSyncExternalStore(onDepthsHere, () => depthsHere(room), () => 0)
  const hidden = useSyncExternalStore(onNarrow, () => narrow.matches)
  return room === '' || some === 0 || hidden ? null : <Everything room={room} />
}

function Everything({ room }: { room: string }): JSX.Element {
  const all = useAllDepths(room), box = useRef<HTMLDivElement>(null)
  // It goes when the last thing with depths does, often just after a press on it. The keyboard is heard only inside the window's own part, so it is handed back there and not lost.
  useLayoutEffect(() => { const el = box.current; return () => { if (el?.contains(document.activeElement)) el.closest<HTMLElement>('.one')?.focus({ preventScroll: true }) } }, [])
  return <div className="zd-all" ref={box}><Choice<DepthName | ''> label="How much of everything here" value={all ?? ''} options={DEPTHS.map((id) => ({ id, label: DEPTH_WORDS[id] }))} onChange={(d) => { if (d !== '') setEverything(room, d) }} /></div>
}
