import type { JSX } from 'react'
import type { PartProps } from './contract'
import VoicePart from './voice'
import FeelPart from './feel'
import FirstPart from './first'
import MovingPart from './moving'
import PhonePart from './phone'
import AgentsPart from './agents'
import BrowserPart from './browser'
import SettingsPart from './settings'
import DepthPart from './depth'

/**
 * M1007. One part for each wave 2 lane that has something at every level, so that lanes do not
 * edit the frame. Each is mounted once and never unmounted by a step in or out; `place` says where the
 * person is. The lead owns this list (docs/eight/RUN.md).
 */
export function Extras(props: PartProps): JSX.Element {
  return (
    <>
      <VoicePart {...props} />
      <FeelPart {...props} />
      <FirstPart {...props} />
      <MovingPart {...props} />
      <PhonePart {...props} />
      <AgentsPart {...props} />
      <BrowserPart {...props} />
      <SettingsPart {...props} />
      <DepthPart {...props} />
    </>
  )
}
