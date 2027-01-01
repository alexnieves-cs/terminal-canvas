import { useLayoutEffect, useRef, useState, type JSX } from 'react'
import type { PartProps, ScreenProps } from '../contract'
import { PACE, useScreenAgent, useSeen } from './agent'
import { Contents, useStarted } from './Contents'
import { FullScreen } from './FullScreen'
import { useHands } from './hands'
import './screen.css'

let lastHeight = 0

/**
 * M1121. ONE AGENT'S SCREEN, at whatever size its box is: what its terminal
 * shows, or what a chat agent is doing. The room draws one per agent. The full
 * one, with the controls, is `FullScreen`.
 */
export function AgentScreen({ engine, panelId, live }: ScreenProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const seen = useSeen(box)
  const [height, setHeight] = useState(lastHeight)
  useLayoutEffect(() => {
    const el = box.current
    if (el === null) return undefined
    // Not asked at once: thirty screens that each ask lay the whole room out in the middle of its first render, and then it
    // is laid out again. The observer's first call comes after the layout. Till then it is as tall as the last one was.
    const sized = new ResizeObserver(() => { lastHeight = el.clientHeight; setHeight(lastHeight) })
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
