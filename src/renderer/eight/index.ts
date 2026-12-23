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
