import { useEffect, useState, type JSX } from 'react'
import { matchShortcut, type ShortcutEvent } from '@shared/shortcuts'
import { getAgent, getAgentIds, getJournal, worldNow } from './agent-world-store'
import { getWorldContext, worldActions } from './world-context-store'
import { getCityMap, getLens, LENSES, lensInfo, resetLens, setCityMap, setLens, stepLens, useLens, type Lens } from './world-lens'
import { findMatches, lensLegend, resetInspect, setFind, useFind } from './world-lens-inspect'
import { lensFacts, type LensFacts } from './world-lens-layout'
import { FIELD_SELECTOR } from './world-select'
import { isWorldOn } from './world-toggle'

/**
 * M706. The lens control and the lens's LIST TWIN — plain DOM, no three.js
 * (`world.door.1` keeps this file off the scene list).
 *
 * The bar is a radio group of five words; `L` steps forward and `Shift+L`
 * back (shortcuts.ts `world-lens`, `world-lens-prev`). The question each lens
 * answers rides under the bar and in a polite live region, so a screen reader
 * hears "City: Where in the code is the work happening?" on every switch.
 *
 * The list twin says in rows what the lens draws, for anyone who would rather
 * read than look and for every screen reader: it is the lens's facts, not a
 * description of the picture. It folds by default and remembers nothing.
 */

/** The lenses' facts as the scene folds them, for the DOM beside it (the twin, the find count, the inspector). */
export function freshFacts(): LensFacts {
  const ctx = getWorldContext()
  const map = getCityMap()
  const now = worldNow()
  const ids = getAgentIds().filter((id) => !id.startsWith('world:'))
  const taskOf = new Map<string, string>()
  for (const t of ctx.tasks) if (t.state !== 'done') for (const m of t.members) if (!taskOf.has(m)) taskOf.set(m, t.id)
  return lensFacts({
    root: map.root,
    lines: new Map(map.files.map((f) => [f.path, f.lines])),
    agents: ids.map((id) => ({ id, name: getAgent(id)?.name ?? id, status: getAgent(id)?.status ?? 'idle', taskId: taskOf.get(id) ?? null })),
    journal: getJournal().filter((e) => e.at <= now),
    tasks: ctx.tasks,
    handoffs: ctx.handoffs,
    now
  })
}

const ago = (ms: number): string => {
  const m = Math.round(ms / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`
}

/** The rows a lens's twin shows. Exported for `verify:world-lens`. */
export function twinRows(lens: Lens, facts: LensFacts): { title: string; detail: string }[] {
  const nameOf = new Map(facts.agents.map((a) => [a.id, a.name]))
  switch (lens) {
    case 'web':
      return facts.agents.map((a) => {
        const files = facts.files.filter((f) => f.touches.some((t) => t.agentId === a.id))
        const shared = files.filter((f) => new Set(f.touches.map((t) => t.agentId)).size > 1)
        return { title: a.name, detail: files.length === 0 ? 'no files this hour' : `${files.length} file${files.length === 1 ? '' : 's'}${shared.length > 0 ? `, ${shared.length} shared` : ''}` }
      })
    case 'city': {
      const by = new Map<string, number>()
      for (const f of facts.files) by.set(f.district || '(root)', (by.get(f.district || '(root)') ?? 0) + 1)
      const rows = [...by].sort((a, b) => b[1] - a[1]).map(([d, n]) => ({ title: d, detail: `${n} file${n === 1 ? '' : 's'} touched` }))
      for (const f of facts.files.filter((x) => x.conflict)) rows.unshift({ title: f.path, detail: 'written by more than one agent' })
      return rows
    }
    case 'river':
      return facts.events.slice(-20).reverse().map((e) => ({ title: `${nameOf.get(e.agentId) ?? e.agentId}: ${e.activity}`, detail: ago(facts.now - e.at) }))
    case 'hall':
      return facts.done.map((d) => ({ title: d.title, detail: `${d.files} file${d.files === 1 ? '' : 's'}, ${d.edits} edit${d.edits === 1 ? '' : 's'}` }))
    default:
      return []
  }
}

export function WorldLensBar(): JSX.Element {
  const lens = useLens()
  const [twin, setTwin] = useState(false)
  const [key, setKey] = useState(true)
  const find = useFind()
  const [facts, setFacts] = useState<LensFacts | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!isWorldOn() || event.repeat) return
      const el = event.target instanceof HTMLElement ? event.target : null
      if (el?.closest(FIELD_SELECTOR) != null) return
      const chord = matchShortcut({ metaKey: event.metaKey || event.ctrlKey, ctrlKey: false, altKey: event.altKey, shiftKey: event.shiftKey, code: event.code } satisfies ShortcutEvent)
      if (chord?.id !== 'world-lens' && chord?.id !== 'world-lens-prev') return
      event.preventDefault()
      setLens(stepLens(getLens(), chord.id === 'world-lens' ? 1 : -1))
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      // A reopened room starts in the Studio (world-lens.ts header), with nothing picked or found.
      resetLens()
      resetInspect()
    }
  }, [])

  // M709. The City is built on the repository's shape, fetched when the City is entered and every
  // half minute while it shows: a read-only git:shape through the world's one door to the canvas.
  useEffect(() => {
    if (lens !== 'city') return
    let live = true
    const fetchShape = (): void => {
      const door = worldActions()
      door?.repoShape?.().then((found) => {
        if (live && found !== null) setCityMap({ root: found.root, files: found.shape.files })
      }).catch(() => undefined)
    }
    fetchShape()
    const timer = window.setInterval(fetchShape, 30_000)
    return () => { live = false; window.clearInterval(timer) }
  }, [lens])

  useEffect(() => {
    if (!twin || lens === 'studio') return
    setFacts(freshFacts())
    const timer = window.setInterval(() => setFacts(freshFacts()), 2000)
    return () => window.clearInterval(timer)
  }, [twin, lens])

  const info = lensInfo(lens)
  const legend = lensLegend(lens)
  const found = find.trim() === '' || lens === 'studio' ? null : findMatches(freshFacts(), find).size
  const rows = twin && facts !== null ? twinRows(lens, facts) : []
  return (
    <div className="world-lenses" data-lens={lens}>
      <div className="world-lenses__bar" role="radiogroup" aria-label="World lens">
        {LENSES.map((l) => (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={l.id === lens}
            className="world-lenses__choice"
            title={`${l.question} (L)`}
            onClick={() => setLens(l.id)}
          >
            {l.label}
          </button>
        ))}
      </div>
      <p className="world-lenses__question" aria-live="polite">{lens === 'studio' ? '' : info.question}</p>
      {lens !== 'studio' && (
        <div className="world-lenses__tools">
          {/* M714. Find: everything that does not match dims, so the answer stands out in any lens. */}
          <input
            type="search"
            className="world-lenses__find"
            placeholder="Find an agent, file or task"
            aria-label="Find in this lens"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { setFind(''); e.currentTarget.blur() } }}
          />
          {found !== null && <span className="world-lenses__found" aria-live="polite">{found === 0 ? 'No match' : `${found} found`}</span>}
          <button type="button" className="world-lenses__twin-toggle" aria-expanded={key} onClick={() => setKey((v) => !v)}>
            {key ? 'Hide key' : 'Key'}
          </button>
          <button type="button" className="world-lenses__twin-toggle" aria-expanded={twin} onClick={() => setTwin((v) => !v)}>
            {twin ? 'Hide list' : 'Show as a list'}
          </button>
        </div>
      )}
      {key && legend.length > 0 && (
        <dl className="world-lenses__legend" aria-label={`${info.label} key`}>
          {legend.map((r) => (
            <div key={r.mark} className="world-lenses__legend-row"><dt>{r.mark}</dt><dd>{r.meaning}</dd></div>
          ))}
        </dl>
      )}
      {twin && lens !== 'studio' && (
        <ul className="world-lenses__twin" aria-label={`${info.label}, as a list`}>
          {rows.length === 0 ? <li className="world-lenses__empty">Nothing here yet this hour</li> : rows.map((r, i) => (
            <li key={`${r.title}-${i}`}><span>{r.title}</span><span className="world-lenses__detail">{r.detail}</span></li>
          ))}
        </ul>
      )}
    </div>
  )
}
