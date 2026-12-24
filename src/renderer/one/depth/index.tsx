import { useSyncExternalStore, type JSX } from 'react'
import { Choice } from '@renderer/eight'
import type { PartProps } from '../contract'
import { depthsHere, onDepthsHere, setEverything } from './Depth'
import { DEPTH_WORDS, DEPTHS, useAllDepths, type DepthName } from './store'

export { Depth, setEverything, type ComingAt, type DepthHandle, type DepthProps, type Form } from './Depth'
export { ChangeDepth, RunDepth, WordsDepth, WholeChange } from './kinds'
export { readPatch, type ChangeFile } from './change'
export { planForms, runForms, wordForms, type PlanStep } from './forms'
export { DepthRoom, setAllDepths, useDepthRoom, type DepthName } from './store'

/** M1220. Everything in the room at one depth. There while there is something in it that has depths. */
export default function DepthPart({ place }: PartProps): JSX.Element | null {
  const room = place.level === 'floor' ? '' : place.roomId
  const all = useAllDepths(room)
  const some = useSyncExternalStore(onDepthsHere, () => depthsHere(room), () => 0)
  if (room === '' || some === 0) return null
  return <div className="zd-all"><Choice<DepthName | ''> label="How much of everything here" value={all ?? ''} options={DEPTHS.map((id) => ({ id, label: DEPTH_WORDS[id] }))} onChange={(d) => { if (d !== '') setEverything(room, d) }} /></div>
}
