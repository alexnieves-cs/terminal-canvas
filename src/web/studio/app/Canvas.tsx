/**
 * Stage 1 prototype (M703). The Studio canvas: panels in one frame, typed
 * ports on their edges, and wires you drag between them. Every decision
 * about a wire (types, loops, a busy input, an outward write) is made by
 * addWire in src/shared/studio/wires.ts; this file draws and asks.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { addWire, type PortRef, type Wire } from '@shared/studio/wires'
import { runWords } from '@shared/studio/kit-supervisor'
import { KIT_GPU_BUDGET, gpuDrawing, gpuPausedOf } from '@shared/studio/kit-gpu'
import { age, agentName } from '@shared/studio/command-lanes'
import { studio, portsOf, nodesOf, connect, disconnect, toast, type Cam, type Panel } from './model'
import { useStore } from './store'
import { flowAt } from './bus'
import { KIND_ICON } from './icons'
import { FileBody, KitBody, LogBody, OutwardBody, VideoBody } from './panels'
import { answer } from './agents'

const PORT_TOP = 60
const PORT_GAP = 24
const FLOW_MS = 500
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

interface PortAt { panel: string; port: string; side: 'in' | 'out'; type: string; x: number; y: number }
interface Drag { from: PortAt; x: number; y: number; over: PortAt | null; reason: string | null }

const keyOf = (p: { panel: string; port: string }): string => `${p.panel}.${p.port}`
/** A point along a wire's curve, t from 0 (output) to 1 (input). */
function along(x1: number, y1: number, x2: number, y2: number, t: number): { x: number; y: number } {
  const dx = Math.max(60, Math.abs(x2 - x1) / 2)
  const u = 1 - t
  const bx = (a: number, b: number, c: number, d: number): number => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
  return { x: bx(x1, x1 + dx, x2 - dx, x2), y: bx(y1, y1, y2, y2) }
}
/** Where along a wire a tag of this size can sit without covering a panel.
    Tries t outward from the preferred spot and falls back to it. */
function tagSpot(a: PortAt, b: PortAt, chars: number, panels: readonly Panel[], prefer: number): { x: number; y: number } {
  const w = chars * 6.4 + 34, h = 24
  for (let i = 0; i <= 16; i++) {
    const t = prefer + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.05
    if (t < 0.12 || t > 0.92) continue
    const at = along(a.x, a.y, b.x, b.y, t)
    const hit = panels.some((p) => at.x + w / 2 > p.x - 4 && at.x - w / 2 < p.x + p.w + 4 && at.y + h / 2 > p.y - 4 && at.y - h / 2 < p.y + p.h + 4)
    if (!hit) return at
  }
  return along(a.x, a.y, b.x, b.y, prefer)
}
function curve(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(60, Math.abs(x2 - x1) / 2)
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`
}

export function fitCam(panels: readonly Panel[], w: number, h: number): Cam {
  if (!panels.length) return { x: 40, y: 40, z: 1 }
  const x0 = Math.min(...panels.map((p) => p.x)) - 60
  const y0 = Math.min(...panels.map((p) => p.y)) - 70
  const x1 = Math.max(...panels.map((p) => p.x + p.w)) + 60
  const y1 = Math.max(...panels.map((p) => p.y + p.h)) + 50
  const z = Math.min(1.4, Math.max(0.25, Math.min(w / (x1 - x0), (h - 70) / (y1 - y0))))
  return { x: (w - (x1 - x0) * z) / 2 - x0 * z, y: (h - 70 - (y1 - y0) * z) / 2 - y0 * z, z }
}

export function Canvas(): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const cam = useStore(studio, (s) => s.cam)
  const panels = useStore(studio, (s) => s.panels)
  const kits = useStore(studio, (s) => s.kits)
  const wires = useStore(studio, (s) => s.wires)
  const toastV = useStore(studio, (s) => s.toast)
  const view = useStore(studio, (s) => s.view)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [panning, setPanning] = useState(false)
  const camRef = useRef(cam)
  camRef.current = cam

  const ports = useMemo(() => {
    const m = new Map<string, PortAt>()
    for (const p of panels) {
      const io = portsOf(p, kits)
      Object.entries(io.inputs).forEach(([port, type], i) => m.set(keyOf({ panel: p.id, port }) + ':in', { panel: p.id, port, side: 'in', type, x: p.x, y: p.y + PORT_TOP + i * PORT_GAP }))
      Object.entries(io.outputs).forEach(([port, type], i) => m.set(keyOf({ panel: p.id, port }) + ':out', { panel: p.id, port, side: 'out', type, x: p.x + p.w, y: p.y + PORT_TOP + i * PORT_GAP }))
    }
    return m
  }, [panels, kits])

  const toWorld = useCallback((cx: number, cy: number): { x: number; y: number } => {
    const r = ref.current?.getBoundingClientRect()
    const c = camRef.current
    return { x: (cx - (r?.left ?? 0) - c.x) / c.z, y: (cy - (r?.top ?? 0) - c.y) / c.z }
  }, [])

  // Fit the frame once the canvas has a size.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    studio.set((s) => ({ ...s, cam: fitCam(s.panels, r.width, r.height) }))
  }, [])

  // Wheel: pinch or ctrl/cmd zooms around the pointer, anything else pans.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      if ((e.target as HTMLElement).closest('.tb,.code,.side')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      studio.set((s) => {
        const c = s.cam
        if (e.ctrlKey || e.metaKey) {
          const z = Math.min(2, Math.max(0.25, c.z * Math.exp(-e.deltaY * 0.0022)))
          const px = e.clientX - r.left, py = e.clientY - r.top
          return { ...s, cam: { x: px - ((px - c.x) * z) / c.z, y: py - ((py - c.y) * z) / c.z, z } }
        }
        return { ...s, cam: { ...c, x: c.x - e.deltaX, y: c.y - e.deltaY } }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Dormancy: a panel wholly outside the view (plus a margin) is dormant.
  // Then the kit GPU budget: of the awake gpu-heavy panels, KIT_GPU_BUDGET draw and the rest pause.
  const selPanel = useStore(studio, (s) => s.selPanel)
  // Kits that are on (starting, running or backing off): only these compete for a GPU slot.
  const kitsOn = useStore(studio, (s) => s.panels.filter((p) => p.kind === 'kit' && ['starting', 'running', 'backoff'].includes(s.runs[p.id]?.state ?? 'off')).map((p) => p.id).join())
  useEffect(() => {
    const id = setTimeout(() => {
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      if (r.width === 0) {
        const all = panels.map((p) => p.id)
        studio.set((s) => (s.dormant.join() === all.join() && s.gpu.drawing.length === 0 && s.gpu.paused.length === 0 ? s : { ...s, dormant: all, gpu: { drawing: [], paused: [] } }))
        return
      }
      const m = 40
      const vx0 = (-cam.x) / cam.z - m, vy0 = (-cam.y) / cam.z - m
      const vx1 = (r.width - cam.x) / cam.z + m, vy1 = (r.height - cam.y) / cam.z + m
      const off = panels.filter((p) => p.x > vx1 || p.x + p.w < vx0 || p.y > vy1 || p.y + p.h < vy0).map((p) => p.id)
      studio.set((s) => {
        const dormant = s.dormant.join() === off.join() ? s.dormant : off
        const on = new Set(kitsOn.split(','))
        const cands = s.panels.map((p) => ({ id: p.id, heavy: p.kind === 'kit' && !!p.kit && !!s.kits[p.kit]?.asks.includes('gpu-heavy') && on.has(p.id), dormant: dormant.includes(p.id), x: p.x, y: p.y, w: p.w, h: p.h }))
        const drawingSet = gpuDrawing(cands, { x0: vx0 + m, y0: vy0 + m, x1: vx1 - m, y1: vy1 - m }, { focused: s.selPanel, held: new Set(s.gpu.drawing), budget: KIT_GPU_BUDGET })
        const drawing = [...drawingSet].sort()
        const paused = gpuPausedOf(cands, drawingSet)
        const gpu = drawing.join() === s.gpu.drawing.join() && paused.join() === s.gpu.paused.join() ? s.gpu : { drawing, paused }
        return dormant === s.dormant && gpu === s.gpu ? s : { ...s, dormant, gpu }
      })
    }, 250)
    return () => clearTimeout(id)
  }, [cam, panels, view, kits, selPanel, kitsOn])

  const pan = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null)
  const move = useRef<{ id: string; x: number; y: number; cx: number; cy: number } | null>(null)

  const onDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    const t = e.target as HTMLElement
    if (t !== ref.current && !t.classList.contains('frame') && !t.classList.contains('world')) return
    pan.current = { x: cam.x, y: cam.y, cx: e.clientX, cy: e.clientY }
    ref.current?.setPointerCapture(e.pointerId)
    setPanning(true)
    studio.set((s) => (s.selWire || s.selPanel ? { ...s, selWire: null, selPanel: null } : s))
  }

  const startPort = (e: React.PointerEvent, at: PortAt): void => {
    e.stopPropagation()
    e.preventDefault()
    ref.current?.setPointerCapture(e.pointerId)
    setDrag({ from: at, x: at.x, y: at.y, over: null, reason: null })
  }

  const startMove = (e: React.PointerEvent, p: Panel): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    e.stopPropagation()
    ref.current?.setPointerCapture(e.pointerId)
    move.current = { id: p.id, x: p.x, y: p.y, cx: e.clientX, cy: e.clientY }
    studio.set((s) => ({ ...s, selPanel: p.id, selWire: null }))
  }

  const onMove = (e: React.PointerEvent): void => {
    if (pan.current) {
      const p = pan.current
      studio.set((s) => ({ ...s, cam: { ...s.cam, x: p.x + e.clientX - p.cx, y: p.y + e.clientY - p.cy } }))
    } else if (move.current) {
      const m = move.current
      const z = camRef.current.z
      const nx = Math.round(m.x + (e.clientX - m.cx) / z), ny = Math.round(m.y + (e.clientY - m.cy) / z)
      studio.set((s) => ({ ...s, panels: s.panels.map((p) => (p.id === m.id ? { ...p, x: nx, y: ny } : p)) }))
    } else if (drag) {
      const w = toWorld(e.clientX, e.clientY)
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-port]') as HTMLElement | null
      let over: PortAt | null = null
      let reason: string | null = null
      if (el) {
        const at = ports.get(`${el.dataset.panel}.${el.dataset.port}:${el.dataset.side}`)
        if (at && at !== drag.from) {
          over = at
          const pair = wirePair(drag.from, at)
          const s = studio.get()
          if (!pair) reason = at.side === 'in' ? 'Start a wire from an output' : 'End a wire on an input'
          else { const r = addWire(s.wires, nodesOf(s), pair.from, pair.to, { id: 'dry' }); reason = r.ok ? null : r.reason }
        }
      }
      setDrag({ ...drag, x: w.x, y: w.y, over, reason })
    }
  }

  const onUp = (): void => {
    if (pan.current) { pan.current = null; setPanning(false) }
    if (move.current) move.current = null
    if (drag) {
      const d = drag
      setDrag(null)
      if (!d.over) return
      const pair = wirePair(d.from, d.over)
      if (!pair) { toast(d.reason ?? 'That is not a wire', { bad: true }); return }
      const r = connect(pair.from, pair.to)
      if (r.ok) {
        toast(r.wire.pending ? `Wired ${pair.from.port} to ${pair.to.port}. It writes outside the canvas, so it waits for your OK` : `Wired ${pair.from.port} to ${pair.to.port}`, { action: { label: 'Undo', run: () => disconnect(r.wire.id) } })
      } else if (/already has a wire/.test(r.reason)) {
        toast(r.reason, { bad: true, action: { label: 'Replace', run: () => { connect(pair.from, pair.to, { replace: true }) } } })
      } else toast(r.reason, { bad: true })
    }
  }

  const frame = useMemo(() => {
    if (!panels.length) return null
    const x0 = Math.min(...panels.map((p) => p.x)) - 28, y0 = Math.min(...panels.map((p) => p.y)) - 28
    const x1 = Math.max(...panels.map((p) => p.x + p.w)) + 28, y1 = Math.max(...panels.map((p) => p.y + p.h)) + 28
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  }, [panels])

  const canvasStyle = { '--z': cam.z, '--gx': `${cam.x}px`, '--gy': `${cam.y}px` } as React.CSSProperties
  return (
    <div ref={ref} className={`canvas${panning ? ' panning' : ''}${drag || move.current ? ' dragging' : ''}`} style={canvasStyle} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div className="world" style={{ transform: `translate(${cam.x}px,${cam.y}px) scale(${cam.z})` }}>
        {frame && (
          <div className="frame" style={{ left: frame.x, top: frame.y, width: frame.w, height: frame.h }}>
            <div className="flabel">Drone pass, Flagstaff <span>{panels.length} panels, {wires.length} wires</span></div>
          </div>
        )}
        <WireLayer ports={ports} drag={drag} startPort={startPort} />
        {panels.map((p) => <PanelView key={p.id} p={p} onHead={startMove} />)}
      </div>
      {toastV && (
        <div className={`toast${toastV.bad ? ' bad' : ''}`} role="status">
          <i />{toastV.text}
          {toastV.action && <button className="btn s sm" onClick={() => { toastV.action?.run(); studio.set((s) => ({ ...s, toast: null })) }}>{toastV.action.label}</button>}
        </div>
      )}
      <Tools />
    </div>
  )
}

/** Orders a drag's two ends as output to input, or null when both are the same side. */
function wirePair(a: PortAt, b: PortAt): { from: PortRef; to: PortRef } | null {
  if (a.side === b.side) return null
  const [o, i] = a.side === 'out' ? [a, b] : [b, a]
  return { from: { panel: o.panel, port: o.port }, to: { panel: i.panel, port: i.port } }
}

/** Wires, ports, their labels and tags. Redrawn four times a second so flowing wires pulse. */
function WireLayer({ ports, drag, startPort }: { ports: Map<string, PortAt>; drag: Drag | null; startPort: (e: React.PointerEvent, at: PortAt) => void }): JSX.Element {
  const wires = useStore(studio, (s) => s.wires)
  const sel = useStore(studio, (s) => s.selWire)
  const panels = useStore(studio, (s) => s.panels)
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(id) }, [])
  const now = performance.now()
  const wired = new Set<string>()
  const flowing = new Set<string>()
  for (const w of wires) {
    wired.add(keyOf(w.from) + ':out'); wired.add(keyOf(w.to) + ':in')
    if (!w.pending && now - (flowAt.get(w.id) ?? -1e9) < FLOW_MS) { flowing.add(keyOf(w.from) + ':out'); flowing.add(keyOf(w.to) + ':in') }
  }
  const title = (id: string): string => panels.find((p) => p.id === id)?.title ?? id
  const ends = (w: Wire): { a: PortAt; b: PortAt } | null => {
    const a = ports.get(keyOf(w.from) + ':out'), b = ports.get(keyOf(w.to) + ':in')
    return a && b ? { a, b } : null
  }
  return (
    <>
      <svg className="wires" width="1" height="1" aria-hidden="true">
        {wires.map((w) => {
          const e = ends(w)
          if (!e) return null
          const d = curve(e.a.x, e.a.y, e.b.x, e.b.y)
          const flow = !w.pending && now - (flowAt.get(w.id) ?? -1e9) < FLOW_MS
          const pick = (): void => studio.set((s) => ({ ...s, selWire: w.id, selPanel: null }))
          return (
            <g key={w.id}>
              <path className={`wire${flow ? ' flow' : ''}${w.pending ? ' pending' : ''}${sel === w.id ? ' sel' : ''}`} d={d} />
              <path className="wire-hit" d={d} onPointerDown={(ev) => { ev.stopPropagation(); pick() }} />
              {flow && !reduced && <circle className="pulse" r="3"><animateMotion dur="1.1s" repeatCount="indefinite" path={d} /></circle>}
            </g>
          )
        })}
        {drag && <path className={`wire drag${drag.reason ? ' no' : ''}`} d={drag.from.side === 'out' ? curve(drag.from.x, drag.from.y, drag.x, drag.y) : curve(drag.x, drag.y, drag.from.x, drag.from.y)} />}
      </svg>
      {[...ports.entries()].map(([k, at]) => {
        const isTarget = drag?.over === at
        return (
          <span key={k}>
            <button
              className={`port${wired.has(k) ? ' on' : ''}${flowing.has(k) ? ' flow' : ''}${isTarget ? (drag?.reason ? ' no' : ' target') : ''}`}
              style={{ left: at.x, top: at.y }}
              data-port={at.port} data-panel={at.panel} data-side={at.side}
              aria-label={`${at.port}, ${at.side === 'in' ? 'input' : 'output'} of ${title(at.panel)}, takes ${at.type}`}
              title={`${at.port} (${at.type})`}
              onPointerDown={(e) => startPort(e, at)}
            />
            <span className="plabel" style={at.side === 'in' ? { left: at.x - 11, top: at.y, transform: 'translateX(-100%)' } : { left: at.x + 11, top: at.y }}>{at.port}</span>
          </span>
        )
      })}
      {wires.map((w) => {
        const e = ends(w)
        if (!e || !(w.by || w.pending || sel === w.id)) return null
        const words = sel === w.id ? `${title(w.from.panel)} ${w.from.port} to ${title(w.to.panel)} ${w.to.port}`.length + 9
          : w.pending ? 30 : `${w.by} wired ${w.from.port} to ${w.to.port}`.length
        const { x, y } = tagSpot(e.a, e.b, words, panels, w.pending && sel !== w.id ? 0.82 : 0.5)
        if (sel === w.id) {
          return (
            <div key={w.id} className="wtag" style={{ left: x, top: y }}>
              {title(w.from.panel)} {w.from.port} to {title(w.to.panel)} {w.to.port}
              <button className="btn s sm" onClick={() => disconnect(w.id)}>Remove</button>
            </div>
          )
        }
        if (w.pending) return <div key={w.id} className="wtag pending" style={{ left: x, top: y }}><span className="dot needs" />{w.by ? `${w.by}'s wire` : 'This wire'} waits for your OK</div>
        return <div key={w.id} className="wtag by" style={{ left: x, top: y }}><span className="mk claude" />{w.by} wired {w.from.port} to {w.to.port}</div>
      })}
      {drag?.over && drag.reason && <div className="wtag" style={{ left: drag.x, top: drag.y - 22, color: 'var(--state-failed-text)' }}>{drag.reason}</div>}
    </>
  )
}

const PanelView = memo(function PanelView({ p, onHead }: { p: Panel; onHead: (e: React.PointerEvent, p: Panel) => void }): JSX.Element {
  const sel = useStore(studio, (s) => s.selPanel === p.id)
  const agent = useStore(studio, (s) => (p.agent ? s.agents.find((a) => a.id === p.agent) : undefined))
  const need = agent?.state === 'wants-you'
  const Icon = KIND_ICON[p.kit ?? p.kind]
  return (
    <section className={`term${sel ? ' sel' : ''}${need ? ' need' : ''}`} data-panel={p.id} style={{ left: p.x, top: p.y, width: p.w, height: p.h }} aria-label={p.title}>
      <header className="th" onPointerDown={(e) => onHead(e, p)}>
        <span className="tab">{p.kind === 'agent' && agent ? <span className={`mk ${['claude', 'codex', 'shell'].includes(agent.agent) ? agent.agent : 'other'}`} /> : Icon ? <Icon /> : null}{p.kind === 'agent' && agent ? agentName(agent) : p.title}</span>
        {p.kind === 'kit' && <span className="kit">kit</span>}
        {p.sub && <span className="br">{p.sub}</span>}
        <Status p={p} />
      </header>
      <div className="clip">
        {p.kind === 'video' && <VideoBody p={p} />}
        {p.kind === 'log' && <LogBody p={p} />}
        {p.kind === 'file' && <FileBody p={p} />}
        {p.kind === 'outward' && <OutwardBody p={p} />}
        {p.kind === 'kit' && <KitBody p={p} />}
        {p.kind === 'agent' && <AgentBody p={p} />}
      </div>
    </section>
  )
})

function Status({ p }: { p: Panel }): JSX.Element | null {
  const run = useStore(studio, (s) => s.runs[p.id])
  const text = useStore(studio, (s) => s.status[p.id])
  const dormant = useStore(studio, (s) => s.dormant.includes(p.id))
  const gpuPaused = useStore(studio, (s) => s.gpu.paused.includes(p.id))
  const agent = useStore(studio, (s) => (p.agent ? s.agents.find((a) => a.id === p.agent) : undefined))
  const pending = useStore(studio, (s) => s.wires.some((w) => w.to.panel === p.id && w.pending))
  let dot = 'idle'
  let words = ''
  if (p.kind === 'kit') {
    const st = run?.state ?? 'off'
    dot = st === 'running' ? 'working' : st === 'backoff' || st === 'stopped' ? 'failed' : 'idle'
    words = st === 'running' && text ? text : runWords(run ?? { state: 'off', crashes: [], refused: 0 }, Date.now())
    if (st === 'running' && gpuPaused) { dot = 'idle'; words = 'paused for the GPU' }
    else if (st === 'starting' && gpuPaused) { dot = 'idle'; words = 'waiting for the GPU' }
  } else if (p.kind === 'agent' && agent) {
    dot = agent.state === 'wants-you' ? 'needs' : agent.state === 'busy' ? 'working' : agent.state === 'idle' ? 'done' : 'idle'
    words = agent.state === 'wants-you' ? 'needs you' : agent.state === 'busy' ? `working ${age(Date.now() - agent.since)}` : agent.state
  } else if (p.kind === 'video') { dot = dormant ? 'idle' : 'working'; words = dormant ? 'paused' : 'playing' }
  else if (p.kind === 'outward') { dot = pending ? 'needs' : 'idle'; words = pending ? 'waits for you' : 'ready' }
  else if (p.kind === 'file') { words = 'sends on edit' }
  else if (p.kind === 'log') { words = '4 rows a second' }
  return <span className="st"><span className={`dot ${dot}`} />{words}</span>
}

function AgentBody({ p }: { p: Panel }): JSX.Element {
  const screen = useStore(studio, (s) => (p.agent ? s.screens[p.agent] : undefined)) ?? ''
  const agent = useStore(studio, (s) => (p.agent ? s.agents.find((a) => a.id === p.agent) : undefined))
  const tb = useRef<HTMLDivElement>(null)
  useEffect(() => { if (tb.current) tb.current.scrollTop = tb.current.scrollHeight }, [screen])
  return (
    <>
      <div className="tb" ref={tb}>{screen.trimEnd()}</div>
      {agent?.state === 'wants-you' && agent.ask && (
        <div className="foot" style={{ background: 'var(--needs-wash)' }}>
          <span style={{ color: 'var(--sb-text)', fontWeight: 500 }}>{agent.ask.text}</span>
          <span className="r" style={{ display: 'flex', gap: 6 }}>
            {agent.ask.choices.map((c, i) => <button key={c} className={`btn sm ${i === (agent.ask?.primary ?? agent.ask!.choices.length - 1) ? 'p' : 's'}`} onClick={() => answer(agent.id, c)}>{c}</button>)}
          </span>
        </div>
      )}
    </>
  )
}

function Tools(): JSX.Element {
  const z = useStore(studio, (s) => s.cam.z)
  const zoom = (f: number): void => {
    const el = document.querySelector('.canvas')
    const r = el?.getBoundingClientRect()
    const px = (r?.width ?? 1000) / 2, py = (r?.height ?? 700) / 2
    studio.set((s) => { const c = s.cam; const nz = Math.min(2, Math.max(0.25, c.z * f)); return { ...s, cam: { x: px - ((px - c.x) * nz) / c.z, y: py - ((py - c.y) * nz) / c.z, z: nz } } })
  }
  const fit = (): void => {
    const r = document.querySelector('.canvas')?.getBoundingClientRect()
    if (r) studio.set((s) => ({ ...s, cam: fitCam(s.panels, r.width, r.height) }))
  }
  return (
    <div className="tools" role="toolbar" aria-label="Canvas">
      <button className="t" onClick={fit}>Fit frame</button>
      <span className="sp" />
      <button className="t" onClick={() => zoom(1 / 1.2)} aria-label="Zoom out">−</button>
      <span className="z">{Math.round(z * 100)}%</span>
      <button className="t" onClick={() => zoom(1.2)} aria-label="Zoom in">+</button>
      <button className="btn p" onClick={() => studio.set((s) => ({ ...s, sheet: { kind: 'kits' } }))}>+ Add</button>
    </div>
  )
}
