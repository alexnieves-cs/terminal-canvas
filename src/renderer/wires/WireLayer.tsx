/**
 * M703. Wires on the canvas: a typed handle per port (inputs on a panel's
 * left edge, outputs on its right), a curve per wire, and the one gesture
 * that makes a wire: drag from an output onto an input.
 *
 * While the drag is over an input, the wire is judged dry (addWire, nothing
 * written) and the handle says yes or no. Let go on a no, or on a panel with
 * no input, and the refusal's reason stays at the drop point in plain words
 * (wires.ts says each one); "already has a wire" offers Replace. A wire is
 * selected by a click on it and taken away with Delete or its Remove; both
 * are one undo step, the panel write useWires makes.
 *
 * The curves sit under the panels (the link layer's slot); the handles sit
 * at their panel's own z, after it in the DOM, so a panel on top still
 * covers a panel below and its handles. Below PORT_MIN_SCALE the host's
 * `.canvas--ports-hidden` hides the handles, as it does the link ports.
 */
import { useEffect, useMemo, useRef, useState, type JSX, type MouseEvent as ReactMouseEvent } from 'react'
import { PORT_WORDS, type PortType } from '@shared/studio/port-types'
import type { PortRef, Wire } from '@shared/studio/wires'
import type { Point, WorldRect } from '@renderer/canvas/viewport'
import type { Panel } from '@renderer/panels/panels'
import type { WiresApi } from './useWires'
import { showRefusal, useWireView } from './wire-store'

/** The first port's height below a panel's top edge (under the header), and the step between ports. */
export const WIRE_HEAD = 50
export const WIRE_STEP = 24
const LIVE_MS = 1_200
const REFUSAL_MS = 6_000

export function portPoint(rect: WorldRect, side: 'in' | 'out', index: number): Point {
  return { x: side === 'in' ? rect.x : rect.x + rect.w, y: rect.y + WIRE_HEAD + index * WIRE_STEP }
}

/** A wire's curve: out to the right, in from the left, bowing more the farther apart. */
export function wirePath(a: Point, b: Point): string {
  const bow = Math.max(40, Math.abs(b.x - a.x) / 2)
  return `M ${a.x} ${a.y} C ${a.x + bow} ${a.y}, ${b.x - bow} ${b.y}, ${b.x} ${b.y}`
}

/** The point at t on wirePath's curve. */
function curveAt(a: Point, b: Point, t: number): Point {
  const bow = Math.max(40, Math.abs(b.x - a.x) / 2)
  const u = 1 - t
  const c1 = { x: a.x + bow, y: a.y }
  const c2 = { x: b.x - bow, y: b.y }
  return {
    x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
    y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y
  }
}

const TAG_TRIES = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]
/**
 * Where a wire's tag sits: the middle of its curve, or the nearest point to
 * it that no panel covers (curves run under the panels, and so do tags), so
 * "Claude wired …" stays readable when a wire crosses a panel.
 */
export function tagPoint(a: Point, b: Point, rects: readonly WorldRect[]): Point {
  const PAD = 16
  for (const t of TAG_TRIES) {
    const p = curveAt(a, b, t)
    if (!rects.some((r) => p.x > r.x - PAD && p.x < r.x + r.w + PAD && p.y > r.y - PAD && p.y < r.y + r.h + PAD)) return p
  }
  return curveAt(a, b, 0.5)
}

export interface WireLayerProps {
  panels: readonly Panel[]
  wires: WiresApi
  readOnly: boolean
  /** Client pixels to world coordinates (the canvas host and camera). */
  toWorld: (clientX: number, clientY: number) => Point
}

interface Drag { from: PortRef; start: Point; at: Point; over: { to: PortRef; ok: boolean; reason?: string } | null }

interface Handle { panel: string; port: string; side: 'in' | 'out'; type: PortType; at: Point; z: number }

export function WireLayer({ panels, wires, readOnly, toWorld }: WireLayerProps): JSX.Element | null {
  const view = useWireView()
  const [drag, setDrag] = useState<Drag | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [, setTick] = useState(0)
  const dragRef = useRef<Drag | null>(null)
  dragRef.current = drag

  const handles = useMemo(() => {
    const out: Handle[] = []
    for (const p of panels) {
      const ports = wires.portsOf(p.rect.id)
      if (ports === null) continue
      Object.entries(ports.inputs).forEach(([port, type], i) => out.push({ panel: p.rect.id, port, side: 'in', type, at: portPoint(p.rect, 'in', i), z: p.z }))
      Object.entries(ports.outputs).forEach(([port, type], i) => out.push({ panel: p.rect.id, port, side: 'out', type, at: portPoint(p.rect, 'out', i), z: p.z }))
    }
    return out
  }, [panels, wires])
  const handleAt = useMemo(() => new Map(handles.map((h) => [`${h.panel}.${h.side}.${h.port}`, h])), [handles])

  const drawn = useMemo(() => wires.graph.flatMap((w: Wire) => {
    const a = handleAt.get(`${w.from.panel}.out.${w.from.port}`)
    const b = handleAt.get(`${w.to.panel}.in.${w.to.port}`)
    return a === undefined || b === undefined ? [] : [{ w, a: a.at, b: b.at }]
  }), [wires.graph, handleAt])

  // The flow pulse fades: re-render while any wire carried a value lately.
  const lastFlow = Math.max(0, ...Object.values(view.flowedAt))
  useEffect(() => {
    if (Date.now() - lastFlow > LIVE_MS) return
    const t = window.setTimeout(() => setTick((n) => n + 1), LIVE_MS)
    return () => window.clearTimeout(t)
  }, [lastFlow])

  // A refusal stays a while, then goes.
  const refusal = view.refusal
  useEffect(() => {
    if (refusal === null) return
    const t = window.setTimeout(() => showRefusal(null), Math.max(0, refusal.at + REFUSAL_MS - Date.now()))
    return () => window.clearTimeout(t)
  }, [refusal])

  // Delete takes the selected wire away; a press anywhere else lets it go.
  useEffect(() => {
    if (selected === null) return
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (t !== null && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      if (e.key === 'Escape') { setSelected(null); return }
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      e.preventDefault()
      e.stopPropagation()
      wires.remove(selected)
      setSelected(null)
    }
    const onDown = (e: MouseEvent): void => {
      if ((e.target as Element | null)?.closest?.('[data-wire-id]') == null) setSelected(null)
    }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onDown, true)
    return () => { window.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDown, true) }
  }, [selected, wires])
  useEffect(() => { if (selected !== null && !wires.graph.some((w) => w.id === selected)) setSelected(null) }, [selected, wires.graph])

  // The drag: document listeners for its life, so a fast pointer never escapes it.
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    const judge = (e: MouseEvent): Drag['over'] => {
      const d = dragRef.current
      if (d === null) return null
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-wire-port]') as HTMLElement | null | undefined
      if (el == null || el.dataset.wireSide !== 'in') return null
      const to = { panel: el.dataset.wirePanel ?? '', port: el.dataset.wirePort ?? '' }
      const r = wires.tryAdd(d.from, to, { dry: true })
      return r.ok ? { to, ok: true } : { to, ok: false, reason: r.reason }
    }
    const onMove = (e: MouseEvent): void => {
      setDrag((d) => (d === null ? d : { ...d, at: toWorld(e.clientX, e.clientY), over: judge(e) }))
    }
    const onUp = (e: MouseEvent): void => {
      const d = dragRef.current
      setDrag(null)
      if (d === null) return
      const at = toWorld(e.clientX, e.clientY)
      const over = judge(e)
      if (over !== null) {
        if (over.ok) { const r = wires.tryAdd(d.from, over.to); if (r.ok) setSelected(null); return }
        const reason = over.reason ?? 'That wire cannot be made'
        showRefusal({ reason, x: at.x, y: at.y, at: Date.now(), ...(reason.endsWith('replace it instead') ? { replace: () => { wires.tryAdd(d.from, over.to, { replace: true }); showRefusal(null) } } : {}) })
        return
      }
      // Let go on a panel, not on a handle: say what that panel takes.
      const panelEl = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-panel-id]') as HTMLElement | null | undefined
      const id = panelEl?.dataset.panelId
      if (id === undefined || id === d.from.panel) return
      const ports = wires.portsOf(id)
      const inputs = ports === null ? [] : Object.keys(ports.inputs)
      const reason = inputs.length === 0
        ? `${wires.titleOf(id)} has no inputs; a wire ends on an input`
        : `Drop on one of ${wires.titleOf(id)}'s inputs: ${inputs.join(', ')}`
      showRefusal({ reason, x: at.x, y: at.y, at: Date.now() })
    }
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setDrag(null) }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [dragging, wires, toWorld])

  const begin = (h: Handle, e: ReactMouseEvent): void => {
    if (readOnly || e.button !== 0 || h.side !== 'out') return
    e.preventDefault()
    e.stopPropagation()
    showRefusal(null)
    setDrag({ from: { panel: h.panel, port: h.port }, start: h.at, at: h.at, over: null })
  }

  if (handles.length === 0 && drawn.length === 0 && refusal === null) return null
  const now = Date.now()
  const busy = new Set(wires.graph.map((w) => `${w.to.panel}.${w.to.port}`))

  return (
    <>
      <svg className="wire-layer" aria-hidden="true" data-wire-layer="">
        {drawn.map(({ w, a, b }) => {
          const live = now - (view.flowedAt[w.id] ?? 0) < LIVE_MS
          const d = wirePath(a, b)
          return (
            <g key={w.id} className={`wire${live ? ' wire--live' : ''}${selected === w.id ? ' wire--selected' : ''}${w.pending ? ' wire--pending' : ''}`}
              data-wire-id={w.id} data-wire-from={`${w.from.panel}.${w.from.port}`} data-wire-to={`${w.to.panel}.${w.to.port}`}
              data-wire-carried={String(view.carried[w.id] ?? 0)} {...(w.by === undefined ? {} : { 'data-wire-by': w.by })}>
              <path className="wire__hit" d={d} onMouseDown={(e) => { if (readOnly) return; e.stopPropagation(); setSelected(w.id) }} />
              <path className="wire__line" d={d} />
            </g>
          )
        })}
      </svg>
      {drawn.map(({ w, a, b }) => {
        if (w.by === undefined && selected !== w.id) return null
        const at = tagPoint(a, b, panels.map((p) => p.rect))
        return (
        <div key={`tag:${w.id}`} className={`wire-tag${selected === w.id ? ' wire-tag--selected' : ''}`} data-wire-id={w.id} data-wire-tag=""
          style={{ left: at.x, top: at.y }}>
          <span>{w.by === undefined ? `${w.from.port} to ${w.to.port}` : `${w.by} wired ${w.from.port} to ${w.to.port}`}</span>
          {selected === w.id && !readOnly ? (
            <button type="button" className="wire-tag__remove" data-wire-remove="" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); wires.remove(w.id); setSelected(null) }}>Remove</button>
          ) : null}
        </div>
        )
      })}
      {handles.map((h) => {
        const key = `${h.panel}.${h.port}`
        const over = drag?.over?.to.panel === h.panel && drag.over.to.port === h.port ? drag.over : null
        const cls = `wire-port wire-port--${h.side}${h.side === 'in' && busy.has(key) ? ' wire-port--wired' : ''}${over === null ? '' : over.ok ? ' wire-port--yes' : ' wire-port--no'}${drag?.from.panel === h.panel && drag.from.port === h.port ? ' wire-port--source' : ''}`
        return (
          <div key={`${h.side}:${key}`} className={cls} style={{ left: h.at.x, top: h.at.y, zIndex: h.z }}
            data-wire-port={h.port} data-wire-panel={h.panel} data-wire-side={h.side} data-wire-type={h.type}
            title={`${h.port}: ${h.side === 'in' ? 'takes' : 'sends'} ${PORT_WORDS[h.type]}`}
            onMouseDown={(e) => begin(h, e)}>
            <span className="wire-port__dot" />
            <span className="wire-port__name">{h.port}</span>
          </div>
        )
      })}
      {drag === null ? null : (
        <svg className="wire-layer wire-layer--ghost" aria-hidden="true">
          <path className={`wire__ghost${drag.over === null ? '' : drag.over.ok ? ' wire__ghost--yes' : ' wire__ghost--no'}`} d={wirePath(drag.start, drag.at)} />
        </svg>
      )}
      {drag?.over != null && !drag.over.ok ? (
        <div className="wire-refusal wire-refusal--hover" role="status" style={{ left: drag.at.x, top: drag.at.y }}>{drag.over.reason}</div>
      ) : null}
      {refusal === null || drag !== null ? null : (
        <div className="wire-refusal" role="status" data-wire-refusal="" style={{ left: refusal.x, top: refusal.y }}>
          <span>{refusal.reason}</span>
          {refusal.replace === undefined ? null : (
            <button type="button" className="wire-refusal__replace" data-wire-replace="" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); refusal.replace?.() }}>Replace</button>
          )}
        </div>
      )}
    </>
  )
}
