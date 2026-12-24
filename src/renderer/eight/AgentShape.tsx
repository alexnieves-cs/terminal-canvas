import { useId, type JSX, type Ref } from 'react'
import { FORM_PATHS, HUES, letterOf, lookOf, ringDash, type AgentLook } from './agent-look'
import type { Mark } from './palette'
import './agent-shape.css'

export interface AgentShapeProps {
  /** Gives the look. The same id is the same shape and colour everywhere. */
  id: string
  name: string
  mark: Mark
  /** 0..1 from a record, or null when nobody counted: the ring then turns and claims no amount. */
  progress?: number | null
  /** Helpers it started. Two are drawn; the label says how many there are. */
  helpers?: number
  /** Its place while it is somewhere else: the outline stays, so what comes back knows where to land. */
  away?: boolean
  /**
   * What a screen reader says after the name. The state WORD comes from
   * panel-state.ts. Leave it out where the name and state are written beside the
   * shape, and the shape is skipped.
   */
  word?: string
  /** CSS pixels across. Leave it out to fill its box. */
  size?: number
  look?: AgentLook
  ref?: Ref<HTMLSpanElement>
}

const BADGE: Partial<Record<Mark, JSX.Element>> = {
  need: <path d="M0-5.2V1M0 5.1v.2" />,
  done: <path d="M-4.6.4-1.4 3.6 4.8-3.4" />,
  fail: <path d="M-3.7-3.7 3.7 3.7M3.7-3.7-3.7 3.7" />
}

/**
 * An agent: the shape and letter say who, the ring says what it is doing and how far
 * it has got. State never rests on colour: building is a line, checking is dotted, a
 * failure is a broken ring, and the three that end or ask carry a sign as well.
 */
export function AgentShape({ id, name, mark, progress = null, helpers = 0, away = false, word, size, look, ref }: AgentShapeProps): JSX.Element {
  const lit = `z8a${useId().replace(/[^\w-]/g, '')}`
  const { form, hue } = look ?? lookOf(id)
  const { fill, letter } = HUES[hue % HUES.length]!
  // Its own colour, darker: a grey or violet shade makes yellow look dirty.
  const deep = `color-mix(in oklab, ${fill} 62%, #000)`
  const d = FORM_PATHS[form % FORM_PATHS.length]!
  const said = word === undefined ? undefined : `${name}, ${word}${helpers > 0 ? `, with ${helpers} ${helpers === 1 ? 'helper' : 'helpers'}` : ''}${away ? ', handing over' : ''}`
  // On one this small the shade, the glint and the colour on the paper cannot be seen, and a room's talk draws forty.
  const small = size !== undefined && size < 30
  const badge = away ? undefined : BADGE[mark]
  return (
    <span
      ref={ref} className="z8-agent" data-mark={mark} data-small={small || undefined} data-calm={(size !== undefined && size < 40) || undefined} data-away={away || undefined}
      data-unknown={(progress === null && (mark === 'build' || mark === 'check')) || undefined} data-agent-id={id}
      style={size === undefined ? undefined : { width: size }}
      {...(said === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': said })}
    >
      {/* Separate pictures, because a whole <svg> turns on the compositor and a <g> inside one repaints every frame.
          And few of them: whatever lies still ON a moving one costs a second layer. Thirty letters on thirty turning
          bodies took a Mac from 17 ms a frame to 20 to 80. So a small agent moves one thing (`data-calm`). */}
      <svg viewBox="0 0 100 100" className="z8-agent__track">
        {/* Its colour, falling on whatever it stands on. Here and not under the body, where it would be a layer of its own. */}
        {!away && !small && <><defs><radialGradient id={`${lit}s`}><stop offset=".45" stopColor={fill} /><stop offset="1" stopColor={fill} stopOpacity="0" /></radialGradient></defs><circle className="z8-agent__cast" cx="50" cy="62" r="36" fill={`url(#${lit}s)`} /></>}
        <circle cx="50" cy="50" r="46" />
      </svg>
      {!away && mark !== 'idle' && <svg viewBox="0 0 100 100" className="z8-agent__ring"><circle cx="50" cy="50" r="46" pathLength={100} strokeDasharray={ringDash(mark, progress)} /></svg>}
      {!away && helpers > 0 && (
        <svg viewBox="0 0 100 100" className="z8-agent__helpers">
          <circle cx="50" cy="-1" r="8" fill={fill} />
          {helpers > 1 && <circle cx="50" cy="101" r="8" fill={fill} />}
        </svg>
      )}
      <span className="z8-agent__self">
      <svg viewBox="0 0 100 100" className="z8-agent__body">
        <defs>
          {/* The same all the way round, because this turns. The light, which must not, is in the face. */}
          <radialGradient id={`${lit}b`}>
            <stop offset=".5" stopColor={fill} />
            <stop offset=".86" style={{ stopColor: `color-mix(in oklab, ${fill} 90%, #000)` }} />
            <stop offset="1" style={{ stopColor: `color-mix(in oklab, ${fill} 92%, #fff)` }} />
          </radialGradient>
        </defs>
        <path d={d} fill={away ? 'none' : `url(#${lit}b)`} />
      </svg>
      {!away && (
        <svg viewBox="0 0 100 100" className="z8-agent__face">
          <defs>
            <radialGradient id={lit}><stop offset="0" stopColor="#fff" stopOpacity=".4" /><stop offset=".5" stopColor="#fff" stopOpacity=".13" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
            {!small && <radialGradient id={`${lit}d`}><stop offset="0" style={{ stopColor: deep }} stopOpacity=".38" /><stop offset="1" style={{ stopColor: deep }} stopOpacity="0" /></radialGradient>}
            {!small && <radialGradient id={`${lit}g`}><stop offset=".2" stopColor="#fff" stopOpacity=".5" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>}
          </defs>
          {/* Shade, light and the glint. Each inside every form at every turn (`eight.agent.6`): they stand still while the body goes round under them. */}
          {!small && <circle className="z8-agent__light" cx="58" cy="60" r="16.5" fill={`url(#${lit}d)`} />}
          <circle className="z8-agent__light" cx="42" cy="39" r="16" fill={`url(#${lit})`} />
          {!small && <circle className="z8-agent__light" cx="37.5" cy="34.5" r="7" fill={`url(#${lit}g)`} />}
          <text x="50" y="61.5" fontSize="33" fill={letter}>{letterOf(name)}</text>
          {badge !== undefined && <g key={mark} className="z8-agent__badge" transform="translate(83 83)"><circle r="15" /><g transform="scale(1.35)">{badge}</g></g>}
        </svg>
      )}
      </span>
    </span>
  )
}
