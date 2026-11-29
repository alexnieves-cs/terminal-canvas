/** Stage 1 prototype (M704). The Airspace lens, loaded on first use so three.js stays out of the main chunk. */
import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { deckLanes } from '@shared/studio/command-lanes'
import { studio } from './model'
import { useStore } from './store'
import { answer } from './agents'
import { Airspace, type World } from './air-scene'

export default function AirspaceView(): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const tags = useRef<HTMLDivElement>(null)
  const air = useRef<Airspace | null>(null)
  const agents = useStore(studio, (s) => s.agents)
  const focus = useStore(studio, (s) => s.focus)
  const [world, setWorld] = useState<World | null>(null)
  const [err, setErr] = useState('')
  const lanes = useMemo(() => deckLanes(agents), [agents])
  useEffect(() => { void fetch('world.json').then((r) => r.json()).then(setWorld).catch((e) => setErr(String(e))) }, [])
  useEffect(() => {
    if (!world || !host.current || !tags.current) return
    try {
      const a = new Airspace(host.current, tags.current, world, { focus: (id) => studio.set((s) => ({ ...s, focus: id })), answer })
      air.current = a
      a.setAgents(studio.get().agents)
      a.setFocus(studio.get().focus, false)
      ;(window as unknown as { __airspace?: Airspace }).__airspace = a
      return () => { a.dispose(); air.current = null }
    } catch (e) { setErr(`WebGL did not start: ${String(e).slice(0, 80)}`) }
  }, [world])
  useEffect(() => { air.current?.setAgents(agents) }, [agents])
  useEffect(() => { air.current?.setFocus(focus, true) }, [focus])
  return (
    <div className="airwrap">
      <div ref={host} style={{ position: 'absolute', inset: 0 }} />
      <div ref={tags} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }} />
      <div className="airhud">
        {world && <span><b>{world.cities.length}</b> repos, <b>{world.cities.reduce((n, c) => n + c.towers.length, 0).toLocaleString()}</b> files</span>}
        <span><b style={{ color: 'var(--state-needs-text)' }}>{lanes.needs.length}</b> need you</span>
        <span><b>{lanes.working.length}</b> working</span>
        <span><b>{lanes.review.length}</b> ready for review</span>
        {world && <button className="btn s sm" onClick={() => air.current?.overview()}>All repos</button>}
        {err && <span style={{ color: 'var(--state-failed-text)' }}>{err}</span>}
      </div>
    </div>
  )
}
