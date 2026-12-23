import { useLayoutEffect, useRef, useState, type JSX } from 'react'
import type { PartProps, ScreenProps } from '../contract'
import { PACE, useScreenAgent, useSeen } from './agent'
import { Contents, useStarted } from './Contents'
import { FullScreen } from './FullScreen'
import { useHands } from './hands'
import './screen.css'

/**
 * M1121. ONE AGENT'S SCREEN, at whatever size its box is: what its terminal
 * shows, or what a chat agent is doing. The room draws one per agent. The full
 * one, with the controls, is `FullScreen`.
 */
export function AgentScreen({ engine, panelId, live }: ScreenProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const seen = useSeen(box)
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (el === null) return undefined
    setHeight(el.clientHeight)
    const sized = new ResizeObserver(() => setHeight(el.clientHeight))
    sized.observe(el)
    return () => sized.disconnect()
  }, [])
  const agent = useScreenAgent(engine, panelId, seen ? (live ? PACE.live : PACE.still) : null, true)
  const hands = useHands(panelId)
  useStarted(engine.registry, agent, seen)
  return (
    <div ref={box} className="zv-screen" data-kind={agent.kind} data-mark={agent.mark} data-yours={hands !== null || undefined}>
      <Contents engine={engine} panelId={panelId} live={live} agent={agent} height={height} />
      {hands !== null && <span className="zv-yours">{hands.state === 'yours' ? 'You have the controls' : 'Stopping for you'}</span>}
    </div>
  )
}

export default function ScreenPart(props: PartProps): JSX.Element | null {
  const { place } = props
  return place.level === 'screen' ? <FullScreen key={place.panelId} {...props} place={place} /> : null
}
