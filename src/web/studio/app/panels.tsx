/**
 * Stage 1 prototype. Panel bodies: the built-in panels (video, flight log,
 * a source file, an outward file write) and the kit panel host.
 */
import { useEffect, useRef, useState, type JSX } from 'react'
import { runWords, isOn } from '@shared/studio/kit-supervisor'
import { KIT_GPU_BUDGET } from '@shared/studio/kit-gpu'
import edgesSource from '../kits/shader/edges.frag'
import { studio, approve, disconnect, type Panel } from './model'
import { useStore } from './store'
import { emit, emitFrames, isRunning, sink, wanted } from './bus'
import { KitHost, hosts } from './kit-host'

const fmt = (t: number): string => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`

export function VideoBody({ p }: { p: Panel }): JSX.Element {
  const v = useRef<HTMLVideoElement>(null)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(24)
  const [playing, setPlaying] = useState(true)
  const dormant = useStore(studio, (s) => s.dormant)
  const wires = useStore(studio, (s) => s.wires)
  useEffect(() => {
    const el = v.current
    if (!el) return
    // A dormant video with nothing live downstream stops decoding.
    const live = isRunning(p.id)
    if (!live && !el.paused) el.pause()
    else if (live && playing && el.paused) void el.play().catch(() => undefined)
  }, [dormant, wires, playing, p.id])
  useEffect(() => {
    const el = v.current
    if (!el) return
    let raf = 0
    let lastFrame = 0
    let busy = false
    let lastT = -1
    let lastShown = 0
    const loop = (): void => {
      raf = requestAnimationFrame(loop)
      if (el.readyState < 2) return
      const now = performance.now()
      const ct = el.currentTime
      if (ct === lastT) return
      lastT = ct
      // The scrub bar redraws four times a second; the time value goes out
      // on every new video frame.
      if (now - lastShown > 250) { lastShown = now; setT(ct) }
      emit({ panel: p.id, port: 'time' }, ct)
      // Frames at up to 15 a second, only when something live takes them.
      if (!busy && now - lastFrame > 66 && wanted({ panel: p.id, port: 'frames' })) {
        lastFrame = now
        busy = true
        void emitFrames({ panel: p.id, port: 'frames' }, el, { w: 640, h: 360 }).finally(() => { busy = false })
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [p.id])
  const toggle = (): void => { const el = v.current; if (!el) return; if (el.paused) { void el.play(); setPlaying(true) } else { el.pause(); setPlaying(false) } }
  return (
    <>
      <div className="media"><video ref={v} src="media/flight-0412.mp4" muted loop autoPlay playsInline onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 24)} /></div>
      <div className="scrub">
        <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
        <span>{fmt(t)}</span>
        <input type="range" min={0} max={dur} step={0.04} value={t} aria-label="Time" onChange={(e) => { if (v.current) v.current.currentTime = Number(e.target.value) }} />
        <span>{fmt(dur)}</span>
      </div>
    </>
  )
}

interface Row { t: number; east: number; north: number; alt: number }
export function LogBody({ p }: { p: Panel }): JSX.Element {
  const [rows, setRows] = useState<Row[]>([])
  const wires = useStore(studio, (s) => s.wires)
  const dormant = useStore(studio, (s) => s.dormant)
  useEffect(() => {
    void fetch('media/flight-0412.csv').then((r) => r.text()).then((txt) => {
      const out: Row[] = []
      for (const line of txt.trim().split('\n').slice(1)) { const [t, e, n, a] = line.split(',').map(Number); if ([t, e, n, a].every(Number.isFinite)) out.push({ t, east: e, north: n, alt: a }) }
      setRows(out)
    })
  }, [])
  // Send the log again whenever a new consumer appears or wakes.
  useEffect(() => {
    if (!rows.length) return
    emit({ panel: p.id, port: 'track' }, rows.map((r) => ({ t: r.t, x: r.east, y: r.alt, z: -r.north })))
    emit({ panel: p.id, port: 'alt' }, rows.map((r) => r.alt))
  }, [rows, wires, dormant, p.id])
  const alts = rows.map((r) => r.alt)
  const lo = Math.min(...alts, 70), hi = Math.max(...alts, 120)
  const path = rows.map((r, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, rows.length - 1)) * 260},${44 - ((r.alt - lo) / (hi - lo)) * 40}`).join('')
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <dl className="kv">
        <dt>Rows</dt><dd>{rows.length} at 4 a second</dd>
        <dt>Length</dt><dd>{rows.length ? fmt(rows[rows.length - 1].t) : ''}</dd>
        <dt>Altitude</dt><dd>{rows.length ? `${Math.round(Math.min(...alts))} to ${Math.round(Math.max(...alts))} m` : ''}</dd>
      </dl>
      <svg width="100%" height="50" viewBox="0 0 260 48" preserveAspectRatio="none" style={{ padding: '0 14px' }}><path d={path} fill="none" stroke="#A0A0A6" strokeWidth="1.4" vectorEffect="non-scaling-stroke" /></svg>
    </div>
  )
}

export function FileBody({ p }: { p: Panel }): JSX.Element {
  const [text, setText] = useState(edgesSource)
  const wires = useStore(studio, (s) => s.wires)
  const dormant = useStore(studio, (s) => s.dormant)
  useEffect(() => {
    const id = setTimeout(() => emit({ panel: p.id, port: 'code' }, text), 350)
    return () => clearTimeout(id)
  }, [text, wires, dormant, p.id])
  return <textarea className="code" spellCheck={false} value={text} aria-label={p.title} onChange={(e) => setText(e.target.value)} />
}

export function OutwardBody({ p }: { p: Panel }): JSX.Element {
  const wire = useStore(studio, (s) => s.wires.find((w) => w.to.panel === p.id))
  const [n, setN] = useState<number | null>(null)
  useEffect(() => { sink(p.id, (_port, v) => setN(Array.isArray(v) ? v.length : 0)); return () => sink(p.id, null) }, [p.id])
  if (!wire) return <div className="blank">Wire boxes here to write them to labels.json. A wire that leaves the canvas waits for your OK.</div>
  if (wire.pending) {
    return (
      <div className="blank">
        <div>This wire writes a file outside the canvas, so it carries nothing until you say yes.</div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <button className="btn s sm" onClick={() => disconnect(wire.id)}>Remove wire</button>
          <button className="btn p sm" onClick={() => approve(wire.id)}>Allow writes</button>
        </div>
      </div>
    )
  }
  return <dl className="kv"><dt>Writes</dt><dd><code>drones/labels/labels.json</code></dd><dt>Now</dt><dd>{n === null ? 'waiting for boxes' : `${n} boxes`}</dd><dt>Note</dt><dd>The prototype counts what it would write; the app writes it.</dd></dl>
}

export function KitBody({ p }: { p: Panel }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const kit = useStore(studio, (s) => (p.kit ? s.kits[p.kit] : undefined))
  const on = useStore(studio, (s) => (p.kit ? isOn(s.switches, p.kit) : false))
  const run = useStore(studio, (s) => s.runs[p.id])
  const gpuPaused = useStore(studio, (s) => s.gpu.paused.includes(p.id))
  const [, tick] = useState(0)
  useEffect(() => {
    if (!kit || !box.current) return
    const h = new KitHost(p.id, kit, box.current)
    if (isOn(studio.get().switches, kit.name)) h.step({ e: 'enable' })
    return () => h.dispose()
  }, [kit, p.id])
  useEffect(() => {
    const h = hosts.get(p.id)
    if (!h) return
    h.step({ e: on ? 'enable' : 'disable' })
  }, [on, p.id])
  useEffect(() => { if (run?.state === 'backoff') { const id = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(id) } }, [run?.state])
  const state = run?.state ?? 'off'
  return (
    <div style={{ position: 'relative', flex: 1, display: 'flex' }}>
      <div ref={box} style={{ flex: 1, display: 'flex', visibility: state === 'running' || state === 'starting' ? 'visible' : 'hidden' }} />
      {!kit && <div className="blank" style={{ position: 'absolute', inset: 0 }}>Loading the kit</div>}
      {kit && state === 'off' && (
        <div className="blank" style={{ position: 'absolute', inset: 0 }}>
          <div>Off. {kit.description ?? ''}<br /><button className="btn s sm" onClick={() => studio.set((s) => ({ ...s, sheet: { kind: 'review', kit: kit.name } }))}>Review and turn on</button></div>
        </div>
      )}
      {kit && (state === 'running' || state === 'starting') && gpuPaused && (
        <div className="gpunote">
          <span>{state === 'running' ? 'Paused' : 'Waiting'}. {KIT_GPU_BUDGET} GPU-heavy panels draw at once.</span>
          <button className="btn s sm" onClick={() => studio.set((s) => ({ ...s, selPanel: p.id, selWire: null }))}>Draw this one</button>
        </div>
      )}
      {kit && (state === 'backoff' || state === 'stopped') && run && (
        <div className="blank" style={{ position: 'absolute', inset: 0 }}>
          <div>
            <b style={{ color: 'var(--state-failed-text)', fontWeight: 600 }}>{runWords(run, Date.now())}</b><br />
            {run.reason ?? ''}. The other kits kept running.<br />
            {state === 'stopped' && <button className="btn s sm" onClick={() => hosts.get(p.id)?.step({ e: 'restart' })}>Restart</button>}
          </div>
        </div>
      )}
    </div>
  )
}
