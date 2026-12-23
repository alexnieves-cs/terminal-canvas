import type { JSX } from 'react'
import type { PartProps, ScreenProps } from '../contract'

/** M1001. A place for lane ZV to build in (docs/eight/lanes/ZV.md). The room draws its small screens with this too. */
export function AgentScreen({ engine, panelId }: ScreenProps): JSX.Element {
  const panel = engine.panels.find((p) => p.rect.id === panelId)
  return <p>{panel === undefined ? 'This agent has no screen open.' : panel.title ?? panelId}</p>
}

export default function ScreenPart({ engine, place, shown }: PartProps): JSX.Element | null {
  return place.level === 'screen' ? <AgentScreen engine={engine} panelId={place.panelId} live={shown} /> : null
}
