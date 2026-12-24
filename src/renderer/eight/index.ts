/**
 * M1040. The one door to the One zoom parts (docs/eight/lanes/ZM.md).
 *
 * Importing it brings the tokens and the faces, which reach nothing outside a
 * `[data-eight]` root. Reach it from behind the switch and with a lazy import:
 * `useLab('oneZoom')`, then `lazy(() => import(…))`, so the 7.x first chunk pays
 * nothing for a design that is off.
 */
import './fonts.css'
import './tokens.css'

export { MARKS, MARK_HEX, markOf, rgbOf, type EightTheme, type Job, type Mark, type Rgb } from './palette'
export { AgentShape, type AgentShapeProps } from './AgentShape'
export { GearGlyph } from './glyphs'
export { HUES, letterOf, lookOf, type AgentLook } from './agent-look'
export { Button, Chip, Choice, IconButton, Switch, type ButtonProps, type ChipProps, type ChoiceProps, type IconButtonProps, type SwitchProps } from './controls'
export { isStill, useStill, useThemeAt } from './environment'
export { Ground, rippleGround, type GroundHandle, type GroundProps } from './Ground'
export type { WaveKind } from './ground-colour'
export type { GroundCamera, GroundLight } from './ground-painter'
export { LeadOrb, type LeadOrbProps } from './LeadOrb'
export { PromptBar, type PromptAttachment, type PromptBarProps, type PromptHandle } from './PromptBar'
export type { PromptMark } from './prompt-marks'
export { appPasteboard, type Pasteboard } from './pasteboard'
export { BroughtCard, Card, Headline, LeadLine, Sheet, type BroughtCardProps, type CardProps, type SheetProps } from './surfaces'
