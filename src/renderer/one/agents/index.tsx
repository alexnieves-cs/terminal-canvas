import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { useLab } from '@renderer/labs/useLabs'
import { isAgentId, type AgentId } from '@shared/rooms'
import type { PartProps } from '../contract'
import { fillSection } from '../settings/sections'
import { AgentSettings } from './AgentSettings'
import { Profile } from './Profile'
import { noteOptIn } from './keep-ready'
import './agents.css'

fillSection('agents', AgentSettings)

/**
 * Whose shape was clicked, or null. A shape inside a button is that button's picture ("Hand it to Ann"), except on a
 * room's card, where it is somebody in the room and the card around it is the way in.
 */
export function shapeAt(target: EventTarget | null): AgentId | null {
  const shape = target instanceof Element ? target.closest<HTMLElement>('[data-agent-id]') : null
  if (shape === null || shape.closest('.one-agent, label, [aria-hidden="true"]:not([data-agent-id])') !== null) return null
  const button = shape.closest('button')
  if (button !== null && !button.classList.contains('one-floor__card')) return null
  // A room's own card wears a shape too, and a room is nobody.
  const id = shape.dataset.agentId
  return id !== undefined && isAgentId(id) ? id : null
}

/** YG: an agent's profile, opened from its shape anywhere. A keyboard opens it from the list in Settings, because a shape is a picture and no stop of its own. */
export default function AgentsPart({ engine, go }: PartProps): JSX.Element {
  const [id, setId] = useState<AgentId | null>(null)
  const here = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const root = here.current?.closest<HTMLElement>('.one')
    if (root == null) return undefined
    // Before anything under it: on a card the shape would otherwise fly you into the room.
    const onClick = (e: MouseEvent): void => {
      const who = shapeAt(e.target)
      // A keyboard's click on a card comes from the card and has no place.
      if (who === null || e.detail === 0) return
      e.preventDefault()
      e.stopPropagation()
      setId(who)
    }
    root.addEventListener('click', onClick, true)
    return () => root.removeEventListener('click', onClick, true)
  }, [])
  const optIn = useLab('agents')
  useEffect(() => noteOptIn(optIn), [optIn])
  const close = useCallback(() => setId(null), [])
  return <><span ref={here} hidden />{id !== null && <Profile key={id} id={id} engine={engine} go={go} onClose={close} />}</>
}
