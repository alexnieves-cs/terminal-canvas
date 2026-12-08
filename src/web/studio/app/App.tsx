/**
 * Stage 1 prototype. The Studio shell: top bar (places, tc console, kits),
 * the bay and canvas, the Command deck, and the keys both views share.
 */
import { useEffect, useMemo, useRef, type JSX } from 'react'
import { parseKitManifest, type KitManifest } from '@shared/studio/kit-manifest'
import { answerTarget, deckLanes, deckOrder, nextAsk } from '@shared/studio/command-lanes'
import { isOn } from '@shared/studio/kit-supervisor'
import { studio, disconnect, undoWire, redoWire, toast } from './model'
import { useStore } from './store'
import { answer, startAgents } from './agents'
import { Canvas } from './Canvas'
import { Bay } from './Bay'
import { Command } from './Command'
import { Console, runLine } from './Console'
import { Sheet } from './Sheets'
import { counts, feed, refusedBy, taps } from './bus'
import { startSlots } from './kit-host'

async function loadKits(): Promise<void> {
  try {
    const names = (await (await fetch('kits/index.json')).json()) as string[]
    const kits: Record<string, KitManifest> = {}
    for (const n of names) {
      const p = parseKitManifest(await (await fetch(`kits/${n}/kit.json`)).json())
      if (p.ok) kits[p.kit.name] = p.kit
      else toast(`kits/${n} was not loaded: ${p.errors[0]}`, { bad: true })
    }
    studio.set((s) => ({ ...s, kits }))
  } catch (e) { toast(`Kits did not load: ${String(e).slice(0, 80)}`, { bad: true }) }
}

// Frame times for the perf readout and the live verify (read-only hooks: nothing here changes state).
const frames: number[] = []
let last = performance.now()
function tickFrames(): void {
  const now = performance.now()
  frames.push(now - last)
  if (frames.length > 600) frames.shift()
  last = now
  requestAnimationFrame(tickFrames)
}
export function p95(): number { const s = [...frames].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length * 0.95)] : 0 }
;(window as unknown as Record<string, unknown>).__studio = {
  get: () => studio.get(),
  run: (line: string) => runLine(line),
  perf: () => ({ p95: p95(), frames: frames.length, heap: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0, sent: counts.sent, refused: counts.refused }),
  resetFrames: () => { frames.length = 0 },
  starts: () => startSlots(),
  // The kit trial's two hooks: a value into a kit input, as a wire would deliver it, and what each output sent.
  feed: (panel: string, port: string, v: unknown) => feed(panel, port, v),
  taps: () => ({ sent: Object.fromEntries(taps), refused: Object.fromEntries(refusedBy) })
}

export function App(): JSX.Element {
  const view = useStore(studio, (s) => s.view)
  const agents = useStore(studio, (s) => s.agents)
  const kits = useStore(studio, (s) => s.kits)
  const sw = useStore(studio, (s) => s.switches)
  const lanes = useMemo(() => deckLanes(agents), [agents])
  const perf = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void loadKits()
    startAgents()
    requestAnimationFrame(tickFrames)
    const id = setInterval(() => {
      const s = studio.get()
      if (perf.current) perf.current.textContent = `frame p95 ${p95().toFixed(1)} ms, ${s.panels.length} panels, ${s.panels.length - s.dormant.length} live`
    }, 500)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'
      const mod = e.metaKey || e.ctrlKey
      const s = studio.get()
      const l = deckLanes(s.agents)
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); document.getElementById('console')?.focus(); return }
      if (mod && e.key === ']') { e.preventDefault(); const id = nextAsk(l, s.focus); if (id) studio.set((st) => ({ ...st, focus: id })); return }
      if (mod && e.key === 'Enter' && t.tagName !== 'TEXTAREA') {
        e.preventDefault()
        const a = answerTarget(l, s.focus)
        if (a) { answer(a.id, a.choice); const id = nextAsk(deckLanes(studio.get().agents), null); studio.set((st) => ({ ...st, focus: id ?? a.id })) }
        return
      }
      if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); studio.set((st) => ({ ...st, view: st.view === 'canvas' ? 'command' : 'canvas' })); return }
      if (typing) return
      if (s.view === 'command' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault()
        const order = deckOrder(l)
        const i = order.findIndex((a) => a.id === s.focus)
        const n = order[Math.min(order.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]
        if (n) studio.set((st) => ({ ...st, focus: n.id }))
        return
      }
      if (s.view === 'canvas' && mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redoWire(); else undoWire(); return }
      if (s.view === 'canvas' && (e.key === 'Delete' || e.key === 'Backspace') && s.selWire) { e.preventDefault(); disconnect(s.selWire); toast('Removed the wire', { action: { label: 'Undo', run: undoWire } }) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onCount = Object.keys(kits).filter((k) => isOn(sw, k)).length
  return (
    <div className="app" style={{ position: 'relative' }}>
      <header className="bar">
        <div className="ws"><span className="av">T</span>Studio</div>
        <div className="places" role="group" aria-label="Place">
          <button aria-pressed={view === 'canvas'} onClick={() => studio.set((s) => ({ ...s, view: 'canvas' }))}>Canvas</button>
          <button aria-pressed={view === 'command'} onClick={() => studio.set((s) => ({ ...s, view: 'command' }))}>Command <span className={`n${lanes.needs.length ? ' need' : ''}`}>{lanes.needs.length}</span></button>
        </div>
        <Console />
        <div className="right">
          <button className="btn s" onClick={() => studio.set((s) => ({ ...s, sheet: { kind: 'kits' } }))}>Kits <span style={{ color: 'var(--sb-faint)', fontWeight: 500 }}>{onCount} on</span></button>
        </div>
      </header>
      <div className="body" style={view === 'command' ? { gridTemplateColumns: '1fr' } : undefined}>
        {view === 'canvas' && <Bay />}
        <div className="view" style={{ display: view === 'canvas' ? 'grid' : 'none' }}>
          <Canvas />
          <div className="perf" ref={perf} aria-live="off" />
        </div>
        {view === 'command' && <Command />}
      </div>
      <Sheet />
    </div>
  )
}
