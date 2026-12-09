import { useEffect, useState, type JSX, type RefObject } from 'react'
import { agentWord } from '@renderer/panels/panel-state'
import type { Tone } from '@renderer/panels/panel-state'
import { getAgent, worldNow } from './agent-world-store'
import { getWorldContext, worldActions } from './world-context-store'
import { MORPH_MS, setLens, useLens } from './world-lens'
import { inspect, setPick, usePick, type LensPick } from './world-lens-inspect'
import { cardBadge, type BadgeKind } from './world-scene'
import { engageFocus, FIELD_SELECTOR } from './world-select'
import type { CameraApi } from './world-set'
import { freshFacts } from './WorldLensBar'

/**
 * M714. The inspector: what a picked token IS, in a card at the right of the
 * room, while a lens shows. Plain DOM, no three.js (`world.door.1` keeps it
 * off the scene list).
 *
 * It is the lens's answer to "what is that?" and a door onward: a file row
 * moves the pick to that file (and the picture re-lights round it), an agent
 * row to that agent; "Show in the Studio" flies back to the room and opens
 * the agent's close-up; "Open" leaves the room for its panel, where there is
 * one (`canOpen`). Escape, or a click on empty floor, lets the pick go.
 *
 * The state word is the badge's (`cardBadge` → `agentWord`), never spelled
 * here (`state.2`), and its colour is the tone's (`[data-tone]`).
 */

const TONE: Readonly<Record<BadgeKind, Tone | undefined>> = {
  busy: agentWord('busy').tone,
  idle: agentWord('idle').tone,
  'wants-you': agentWord('wants-you').tone,
  quiet: undefined,
  stopped: 'exited'
}

const KIND_WORD: Readonly<Record<LensPick['kind'], string>> = { agent: 'Agent', file: 'File', done: 'Finished' }

export function WorldLensInspector({ camera }: { camera: RefObject<CameraApi | null> }): JSX.Element | null {
  const lens = useLens()
  const pick = usePick()
  const [, setTick] = useState(0)

  // The card's facts move with the room: re-read every two seconds while something is picked.
  useEffect(() => {
    if (pick === null) return
    const timer = window.setInterval(() => setTick((n) => n + 1), 2000)
    return () => window.clearInterval(timer)
  }, [pick])

  useEffect(() => {
    if (pick === null) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      const el = event.target instanceof HTMLElement ? event.target : null
      if (el?.closest(FIELD_SELECTOR) != null) return
      // The pick is the innermost thing open: Escape lets it go and goes no further, so it never
      // also leaves TV or the room (both listen for Escape after this, in the bubble).
      event.stopImmediatePropagation()
      event.preventDefault()
      setPick(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [pick])

  if (lens === 'studio' || pick === null) return null
  const ctx = getWorldContext()
  const now = worldNow()
  const badge = (id: string): { word: string; kind: BadgeKind } | null => {
    const r = getAgent(id)
    return r ? cardBadge(r, now) : null
  }
  const info = inspect({
    facts: freshFacts(),
    word: (id) => badge(id)?.word ?? '',
    more: ctx.facts,
    tasks: new Map(ctx.tasks.map((t) => [t.id, t.title]))
  }, pick)
  if (info === null) return null
  const tone = pick.kind === 'agent' ? TONE[badge(pick.key)?.kind ?? 'quiet'] : undefined
  const door = worldActions()

  const showInStudio = (id: string): void => {
    setLens('studio')
    setPick(null)
    // The room flies back first; the close-up follows once the tokens have landed.
    window.setTimeout(() => {
      engageFocus(id)
      camera.current?.focus(id)
    }, MORPH_MS)
  }

  return (
    <aside className="world-inspect" data-kind={info.kind} aria-label={`${KIND_WORD[info.kind]}: ${info.title}`}>
      <header className="world-inspect__head">
        <span className="world-inspect__kind">{KIND_WORD[info.kind]}</span>
        <button type="button" className="world-inspect__close" title="Close (Esc)" onClick={() => setPick(null)}>Close</button>
      </header>
      <h3 className="world-inspect__title">{info.title}</h3>
      {info.subtitle !== '' && (
        <p className="world-inspect__subtitle" {...(tone !== undefined ? { 'data-tone': tone } : {})}>{info.subtitle}</p>
      )}
      <dl className="world-inspect__rows">
        {info.rows.map((r, i) => (
          <div key={`${r.label}-${i}`} className="world-inspect__row">
            <dt>{r.label}</dt>
            <dd>
              {r.link
                ? <button type="button" className="world-inspect__link" title={`Inspect ${r.value}`} onClick={() => setPick(r.link!)}>{r.value}</button>
                : r.value}
            </dd>
          </div>
        ))}
      </dl>
      {info.kind === 'agent' && (
        <div className="world-inspect__actions">
          <button type="button" onClick={() => showInStudio(pick.key)}>Show in the Studio</button>
          {door?.canOpen(pick.key) === true && <button type="button" onClick={() => door.open(pick.key)}>Open</button>}
        </div>
      )}
    </aside>
  )
}
