/**
 * Stage 1 prototype. Carries values along wires. A panel emits on one of
 * its outputs; the bus finds the flowing wires into running panels
 * (liveTargets), checks the value against the output's type, and hands it to
 * each target. Pending wires and dormant targets carry nothing, and neither
 * do panels waiting for a GPU slot (they rest like dormant ones, see nodesOf).
 */
import { liveTargets, type PortRef } from '@shared/studio/wires'
import { checkValue, type PortType } from '@shared/studio/port-types'
import { studio, running, portsOf } from './model'

export type Sink = (port: string, v: unknown, transfer?: Transferable[]) => void
const sinks = new Map<string, Sink>()
export const flowAt = new Map<string, number>()
export const counts = { sent: 0, refused: 0 }

let live = new Set<string>()
let lastWires: unknown = null
let lastDormant: unknown = null
let lastGpu: unknown = null
let lastPanels: unknown = null
// The panel list counts too: a panel added on screen changes no wire and no dormant list, and
// without it the new panel stayed out of the running set, paused, until something else moved.
function refresh(): void {
  const s = studio.get()
  if (s.wires === lastWires && s.dormant === lastDormant && s.gpu === lastGpu && s.panels === lastPanels) return
  lastWires = s.wires; lastDormant = s.dormant; lastGpu = s.gpu; lastPanels = s.panels
  live = running()
}
studio.sub(refresh)
refresh()

export function isRunning(id: string): boolean { refresh(); return live.has(id) }
export function sink(id: string, fn: Sink | null): void { if (fn) sinks.set(id, fn); else sinks.delete(id) }

function typeOf(from: PortRef): PortType | undefined {
  const s = studio.get()
  const p = s.panels.find((x) => x.id === from.panel)
  return p ? portsOf(p, s.kits).outputs[from.port] : undefined
}

/** True when a value would reach anything: lets a source skip work nobody needs. */
export function wanted(from: PortRef): boolean { refresh(); return liveTargets(studio.get().wires, live, from).length > 0 }

/**
 * For the kit trial (scripts/studio-kit-try.cjs): what each output last sent,
 * kept small (frames as their size), and nothing else reads it.
 */
export const taps = new Map<string, { n: number; last: unknown }>()
/** For the kit trial: values each kit panel sent that its host refused (an undeclared port or the wrong shape). */
export const refusedBy = new Map<string, number>()
const tapOf = (type: PortType, v: unknown): unknown => (type === 'frames' || type === 'pcm' ? { width: (v as { width?: number }).width, height: (v as { height?: number }).height, length: (v as { length?: number }).length } : v)

/**
 * For the kit trial: hand a kit panel's input a value the way a wire would,
 * after the same type check, and only while the panel is running.
 */
export function feed(panel: string, port: string, v: unknown): 'sent' | 'refused' | 'no such input' | 'not running' {
  refresh()
  const s = studio.get()
  const p = s.panels.find((x) => x.id === panel)
  const type = p ? portsOf(p, s.kits).inputs[port] : undefined
  if (!type) return 'no such input'
  if (!checkValue(type, v)) return 'refused'
  const to = sinks.get(panel)
  if (!to || !live.has(panel)) return 'not running'
  to(port, v, typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap ? [v] : undefined)
  return 'sent'
}

/** Send a value. False when the type check refused it. */
export function emit(from: PortRef, v: unknown): boolean {
  refresh()
  const type = typeOf(from)
  if (!type || !checkValue(type, v)) { counts.refused++; return false }
  const key = `${from.panel}.${from.port}`
  taps.set(key, { n: (taps.get(key)?.n ?? 0) + 1, last: tapOf(type, v) })
  const now = performance.now()
  for (const w of liveTargets(studio.get().wires, live, from)) {
    const to = sinks.get(w.to.panel)
    if (!to) continue
    to(w.to.port, v)
    flowAt.set(w.id, now)
    counts.sent++
  }
  return true
}

/** Frames: one fresh bitmap per target, moved (not copied) into the target. */
export async function emitFrames(from: PortRef, src: CanvasImageSource & { videoWidth?: number }, size: { w: number; h: number }): Promise<void> {
  refresh()
  const targets = liveTargets(studio.get().wires, live, from)
  if (!targets.length) return
  const now = performance.now()
  await Promise.all(targets.map(async (w) => {
    const to = sinks.get(w.to.panel)
    if (!to) return
    const bmp = await createImageBitmap(src as ImageBitmapSource, { resizeWidth: size.w, resizeHeight: size.h, resizeQuality: 'medium' })
    if (!checkValue('frames', bmp)) { bmp.close(); counts.refused++; return }
    to(w.to.port, bmp, [bmp])
    flowAt.set(w.id, now)
    counts.sent++
  }))
}
