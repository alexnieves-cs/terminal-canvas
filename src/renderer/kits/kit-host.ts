/**
 * M702. Hosts one kit panel in the app: a sandboxed tc-kit:// frame, one
 * MessagePort, and the supervisor. Ported from the Studio prototype's
 * kit-host.ts (src/web/studio/app/kit-host.ts) with the same rules:
 * - the frame's sandbox is exactly KIT_SANDBOX (`allow-scripts`, never
 *   allow-same-origin), checked on every mount;
 * - the page carries the kit CSP (connect-src 'none'); main serves it with
 *   the same CSP as a header, and only while the kit is on;
 * - a value a kit sends must be on a declared output and pass its type, or
 *   it is refused, and 20 refusals in a row count as a crash;
 * - a kit that throws, hangs (3 missed pings) or never says ready in 5 s is
 *   torn down and restarted after 1, 2 then 4 s; after 3 crashes in a minute
 *   it stops and says so in its panel;
 * - every kit starts on the shared site (one renderer process for all kits).
 *   A stall there catches every kit in it: when kits of two or more names
 *   stop answering together, each restarts on its own site and the stall
 *   counts against none of them. A kit that stalls alone crashes as usual
 *   and also restarts on its own site. Once on its own site, a kit stays
 *   there until the app reloads, so a kit that stalls again does so alone;
 * - at most SUPERVISION.maxStarting frames start at once, one per site;
 * - a gpu-heavy kit starts only with a slot in the GPU budget (kit-gpu.ts);
 *   without one it waits unmounted, and one that loses its slot pauses on
 *   its last frame.
 * - camera and microphone are never delegated in this build: `allow` stays
 *   "camera 'none'; microphone 'none'; geolocation 'none'".
 *
 * Inputs and outputs go through kit-bus.ts, the seam wires will use.
 */
import { KIT_SANDBOX, kitFrameUrl, sandboxIsTight } from '@shared/studio/kit-sandbox'
import { OFF, SUPERVISION, clockResumed, stepKit, type KitEvent } from '@shared/studio/kit-supervisor'
import { gpuDrawing, type GpuCandidate } from '@shared/studio/kit-gpu'
import { checkValue } from '@shared/studio/port-types'
import type { KitManifest } from '@shared/studio/kit-manifest'
import { KIT_NO_ANSWER, KIT_REPLY_MAX, KIT_SHARED_HOST, KIT_VERB_TIMEOUT_MS, type KitVerbReply, type KitVerbRequest } from '@shared/panel-kits'
import { kitsStore } from './kit-store'
import { publishKitOutput, setKitSink } from './kit-bus'

/** The `allow` every kit frame gets: no device is delegated to a kit in this build. */
type VerbAnswer = { ok: true; reply: string } | { ok: false; reason: string }

export const KIT_FRAME_ALLOW = "camera 'none'; microphone 'none'; geolocation 'none'"

export const hosts = new Map<string, KitHost>()
let pending = 0

/** Kits a stall moved to their own site, by name, until the app reloads. */
const soloKits = new Set<string>()
/** The site, and so the process, a kit's frames load into. */
function siteOf(h: KitHost): string { return soloKits.has(h.kit.name) ? h.kit.name : KIT_SHARED_HOST }

const startQueue: KitHost[] = []
const starting = new Set<KitHost>()
const startEnded = new Map<string, number>()
function sharedAt(h: KitHost): number | undefined {
  const site = siteOf(h)
  if ([...starting].some((o) => o !== h && siteOf(o) === site)) return Date.now()
  return startEnded.get(site)
}
/** The clock's last tick, and when it last came back late (the window was blocked and sent no pings). */
let clockAt: number | undefined
let clockResumedAt = 0
/** Missed pings count from the latest of these: a start on the kit's site, or the clock coming back late. */
function graceFrom(h: KitHost): number | undefined {
  const s = sharedAt(h)
  return clockResumedAt === 0 ? s : Math.max(s ?? 0, clockResumedAt)
}
function leaveStart(h: KitHost): void {
  if (starting.has(h)) startEnded.set(siteOf(h), Date.now())
  const i = startQueue.indexOf(h)
  if (i >= 0) startQueue.splice(i, 1)
  starting.delete(h)
}
let pumping = false
function pumpStarts(): void {
  if (pumping) return
  pumping = true
  try {
    const drawing = kitsStore.get().gpu.drawing
    for (let i = 0; i < startQueue.length && starting.size < SUPERVISION.maxStarting;) {
      const h = startQueue[i]!
      if (h.heavy && !drawing.includes(h.panel)) { i++; continue }
      if ([...starting].some((o) => siteOf(o) === siteOf(h))) { i++; continue }
      startQueue.splice(i, 1)
      starting.add(h)
      h.mount()
      h.step({ e: 'mounted' })
    }
  } finally { pumping = false }
}

/** Read-only, for the checks: how many frames are starting and waiting. */
export function startSlots(): { starting: number; waiting: number } { return { starting: starting.size, waiting: startQueue.length } }

/**
 * Before the pings are judged: the running panels on the shared site that
 * have missed the ping window. Every one of them goes to its own site. When
 * they are kits of two or more names, the shared process stalled and nobody
 * can say which kit blocked it, so they move and no crash is counted; one
 * kit alone is the one that stalled, and its tick crashes it as usual.
 */
function judgeSharedStall(): void {
  const now = Date.now()
  const limit = SUPERVISION.pingMs * SUPERVISION.missedPings
  const runs = kitsStore.get().runs
  const silentFor = (h: KitHost): number | null => {
    if (siteOf(h) !== KIT_SHARED_HOST || startQueue.includes(h)) return null
    const run = runs[h.panel]
    return run?.state === 'running' && run.lastPong !== undefined ? now - Math.max(run.lastPong, graceFrom(h) ?? 0) : null
  }
  const shared = [...hosts.values()].map((h) => ({ h, quiet: silentFor(h) })).filter((x): x is { h: KitHost; quiet: number } => x.quiet !== null)
  if (!shared.some((x) => x.quiet >= limit)) return
  // M866. Everyone one ping short of the limit is in the same stall. The
  // frames on the shared site answer from ONE process, so when it blocks
  // they all fall silent at once; but their last answers land a few ms
  // apart, and a tick that falls between them (the clock drifts under load)
  // saw only the first kit past the limit. It alone was moved, crashed by
  // its own tick, and every other kit then crossed the line alone on the
  // next tick and crashed too: the stall was counted against all three
  // (verify:app-kits:electron appkit.e2e.8 on a loaded runner, and .9 red
  // after it with crash-test out of restarts). A healthy frame answers
  // every tick, so two missed pings cannot be one that is still working.
  const caught = shared.filter((x) => x.quiet >= limit - SUPERVISION.pingMs).map((x) => x.h)
  const names = new Set(caught.map((h) => h.kit.name))
  for (const n of names) soloKits.add(n)
  if (names.size < 2) return
  for (const h of caught) h.step({ e: 'move', reason: 'restarted on its own after a stall in the shared process' })
}

export class KitHost {
  frame: HTMLIFrameElement | null = null
  port: MessagePort | null = null
  /** Set by the panel: true while any of its box is on screen. */
  visible = true
  private n = 0
  /** A kit's answer, or why there is none: the socket says ok only for an answer. */
  private replies = new Map<string, (r: VerbAnswer) => void>()
  private paused = false
  readonly heavy: boolean

  constructor(readonly panel: string, readonly kit: KitManifest, private box: HTMLElement) {
    this.heavy = kit.asks.includes('gpu-heavy')
    hosts.set(panel, this)
    setKitSink(panel, kit, (port, v, transfer) => {
      if (!this.port || this.paused) { for (const t of transfer ?? []) (t as ImageBitmap).close?.(); return false }
      this.port.postMessage({ t: 'in', port, v }, transfer ?? [])
      return true
    })
    recomputeGpu()
    this.step({ e: 'enable' })
  }

  /** The panel's box on screen, for the GPU budget. */
  rect(): DOMRect { return this.box.getBoundingClientRect() }

  step(ev: KitEvent): void {
    const s = kitsStore.get()
    const r = stepKit(s.runs[this.panel] ?? OFF, ev, Date.now())
    if (r.run !== s.runs[this.panel]) kitsStore.set((st) => ({ ...st, runs: { ...st.runs, [this.panel]: r.run } }))
    if (r.action === 'mount') {
      this.unmount()
      leaveStart(this)
      startQueue.push(this)
    } else if (r.action === 'unmount') this.unmount()
    if (r.run.state !== 'starting') leaveStart(this)
    pumpStarts()
  }

  mount(): void {
    this.unmount()
    const f = document.createElement('iframe')
    f.className = 'kit-node__frame'
    f.setAttribute('sandbox', KIT_SANDBOX)
    f.setAttribute('allow', KIT_FRAME_ALLOW)
    f.setAttribute('title', `${this.kit.title} kit`)
    f.setAttribute('referrerpolicy', 'no-referrer')
    if (!sandboxIsTight(f.getAttribute('sandbox') ?? '')) throw new Error('kit sandbox is not tight')
    f.src = kitFrameUrl(this.kit, { app: true, solo: soloKits.has(this.kit.name) }, this.panel)
    f.addEventListener('load', () => this.connect(f), { once: true })
    this.frame = f
    this.box.replaceChildren(f)
  }

  /** Hand the frame its one port. Once per frame, and only to the frame this host mounted. */
  connect(f: HTMLIFrameElement): void {
    if (this.frame !== f || !f.contentWindow || this.port) return
    const ch = new MessageChannel()
    this.port = ch.port1
    ch.port1.onmessage = (e) => this.onMessage(e.data as Record<string, unknown>)
    f.contentWindow.postMessage({ tc: 'init', kit: this.kit.name }, '*', [ch.port2])
    if (this.paused) ch.port1.postMessage({ t: 'pause', on: true })
  }

  owns(source: MessageEventSource | null): boolean { return !!this.frame && source === this.frame.contentWindow }

  unmount(): void {
    this.port?.close()
    this.port = null
    this.frame?.remove()
    this.frame = null
    for (const r of this.replies.values()) r({ ok: false, reason: `${this.kit.title} stopped before it answered` })
    this.replies.clear()
  }

  private onMessage(m: Record<string, unknown>): void {
    switch (m['t']) {
      case 'ready': this.step({ e: 'ready' }); break
      case 'pong': this.step({ e: 'pong' }); break
      case 'error': this.step({ e: 'error', reason: String(m['msg'] ?? 'error').slice(0, 120) }); break
      case 'status': kitsStore.set((s) => ({ ...s, status: { ...s.status, [this.panel]: String(m['text'] ?? '').slice(0, 80) } })); break
      case 'out': {
        const port = typeof m['port'] === 'string' ? m['port'] : undefined
        const type = port === undefined ? undefined : this.kit.outputs[port]
        if (type === undefined || port === undefined || !checkValue(type, m['v'])) { this.step({ e: 'refused' }); break }
        publishKitOutput(this.panel, port, m['v'])
        this.step({ e: 'accepted' })
        break
      }
      case 'verb-reply': {
        const id = typeof m['id'] === 'string' ? m['id'] : undefined
        const r = id === undefined ? undefined : this.replies.get(id)
        if (r !== undefined && id !== undefined) { this.replies.delete(id); r({ ok: true, reply: String(m['text'] ?? '').slice(0, KIT_REPLY_MAX) }) }
        break
      }
    }
  }

  tick(): void {
    if (startQueue.includes(this)) return
    this.port?.postMessage({ t: 'ping', n: ++this.n })
    this.step({ e: 'tick', sharedAt: graceFrom(this) })
  }

  /** True when this changed the panel's pause. */
  pause(on: boolean): boolean {
    if (on === this.paused) return false
    this.paused = on
    this.port?.postMessage({ t: 'pause', on })
    return true
  }

  isPaused(): boolean { return this.paused }

  verb(name: string, args: readonly string[]): Promise<VerbAnswer> {
    const state = kitsStore.get().runs[this.panel]?.state
    if (!this.port || state !== 'running') return Promise.resolve({ ok: false, reason: `${this.kit.title} is not running${state === undefined ? '' : ` (${state})`}` })
    const id = `v${++pending}`
    return new Promise((res) => {
      this.replies.set(id, res)
      this.port?.postMessage({ t: 'verb', id, name, args: [...args] })
      setTimeout(() => { if (this.replies.delete(id)) res({ ok: false, reason: KIT_NO_ANSWER }) }, KIT_VERB_TIMEOUT_MS)
    })
  }

  /** The panel's Restart after a stop: the supervisor's own event. */
  restart(): void { this.step({ e: 'restart' }) }

  dispose(): void {
    leaveStart(this)
    this.unmount()
    setKitSink(this.panel, null, null)
    hosts.delete(this.panel)
    kitsStore.set((s) => {
      const runs = { ...s.runs }
      delete runs[this.panel]
      const status = { ...s.status }
      delete status[this.panel]
      return { ...s, runs, status }
    })
    recomputeGpu()
    pumpStarts()
  }
}

/** The GPU budget over every heavy kit panel's box on screen; the selected panel first. */
let focusedPanel: string | null = null
export function setKitFocus(panel: string | null): void {
  if (focusedPanel === panel) return
  focusedPanel = panel
  recomputeGpu()
}

export function recomputeGpu(): void {
  const cands: GpuCandidate[] = []
  for (const h of hosts.values()) {
    const r = h.rect()
    cands.push({ id: h.panel, heavy: h.heavy, dormant: false, x: r.left, y: r.top, w: r.width, h: r.height })
  }
  const s = kitsStore.get()
  const drawingSet = gpuDrawing(cands, { x0: 0, y0: 0, x1: window.innerWidth, y1: window.innerHeight }, { focused: focusedPanel, held: new Set([...s.held, ...s.gpu.drawing]) })
  const drawing = [...drawingSet].sort()
  const paused = cands.filter((c) => c.heavy && !drawingSet.has(c.id)).map((c) => c.id).sort()
  const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])
  if (!same(drawing, s.gpu.drawing) || !same(paused, s.gpu.paused)) kitsStore.set((st) => ({ ...st, gpu: { drawing, paused } }))
}

/** "Draw this one": the person's choice goes first in the GPU order. */
export function holdKitPanel(panel: string): void {
  kitsStore.set((s) => ({ ...s, held: [panel, ...s.held.filter((p) => p !== panel)].slice(0, 6) }))
  setKitFocus(panel)
  recomputeGpu()
}

/**
 * `tc <space> <verb>`: to the panel named by --panel, or the first open
 * panel of the kit. The reply is the kit's words, cut to 300 characters.
 */
export async function runKitVerb(req: KitVerbRequest): Promise<KitVerbReply> {
  const of = [...hosts.values()].filter((h) => h.kit.name === req.kit)
  const h = req.panel === undefined ? of[0] : of.find((x) => x.panel === req.panel)
  if (h === undefined) return { kind: 'refused', reason: req.panel === undefined ? `no ${req.kit} panel is open; tc kit add ${req.kit} adds one` : `no ${req.kit} panel ${req.panel}` }
  const answer = await h.verb(req.verb, req.args)
  return answer.ok ? { kind: 'ok', panel: h.panel, reply: answer.reply } : { kind: 'refused', reason: answer.reason }
}

/**
 * M703. The wire running set, handed in by the wire layer: given which
 * panels are dormant on their own, which panels run (a dormant panel still
 * runs while a running panel downstream needs it). Null until wires exist.
 */
export type WireRunning = (dormant: (panel: string) => boolean) => ReadonlySet<string>
let wireRunning: WireRunning | null = null
const pauseListeners = new Set<() => void>()

/** Hard pauses no wire lifts: the window is hidden, or the GPU budget has no slot for it. */
function hardPaused(h: KitHost, s: ReturnType<typeof kitsStore.get>): boolean {
  return document.hidden || s.gpu.paused.includes(h.panel)
}

/** A kit panel is dormant on its own when it is hard-paused or off screen. No host (off, missing) is dormant. */
export function kitDormant(panel: string): boolean {
  const h = hosts.get(panel)
  return h === undefined || hardPaused(h, kitsStore.get()) || !h.visible
}

function pauseAll(): void {
  const s = kitsStore.get()
  // M703. Off screen pauses a kit unless a running panel downstream needs
  // what it sends; with no wire layer it is the M702 rule unchanged.
  const running = wireRunning === null ? null : wireRunning(kitDormant)
  let changed = false
  for (const h of hosts.values()) {
    if (h.pause(hardPaused(h, s) || (running === null ? !h.visible : !running.has(h.panel)))) changed = true
  }
  if (changed) for (const l of [...pauseListeners]) l()
}

/** M703. The wire layer's door: set the running-set reader (null removes it) and re-judge every pause. */
export function setWireRunning(fn: WireRunning | null): void {
  wireRunning = fn
  pauseAll()
}

/** M703. Re-judge every pause now (the wires changed). */
export function refreshKitPause(): void { pauseAll() }

/** M703. Called after any kit panel's pause changed, so a state source can resend to a panel that woke. */
export function onKitPauseChange(l: () => void): () => void {
  pauseListeners.add(l)
  return () => { pauseListeners.delete(l) }
}

/** M703. Whether a kit panel takes values now: running and not paused. */
export function kitTakes(panel: string): boolean {
  const h = hosts.get(panel)
  return h !== undefined && !h.isPaused() && kitsStore.get().runs[panel]?.state === 'running'
}

let clock: number | null = null
/** Once per renderer: one clock for every kit, the hello door and the pause rule. */
export function wireKitHosts(): void {
  if (clock !== null) return
  clock = window.setInterval(() => {
    const now = Date.now()
    if (clockResumed(clockAt, now)) clockResumedAt = now
    clockAt = now
    recomputeGpu()
    judgeSharedStall()
    for (const h of hosts.values()) h.tick()
  }, SUPERVISION.pingMs)
  // A kit runtime's hello: hand over the port now rather than at load. Only
  // the frame a host mounted can get that host's port.
  window.addEventListener('message', (e: MessageEvent) => {
    if ((e.data as { tc?: string } | null)?.tc !== 'hello') return
    for (const h of hosts.values()) if (h.owns(e.source) && h.frame) { h.connect(h.frame); return }
  })
  document.addEventListener('visibilitychange', pauseAll)
  kitsStore.sub(() => { pauseAll(); pumpStarts() })
}

/** The panel's own visibility, from its IntersectionObserver. */
export function setKitVisible(panel: string, visible: boolean): void {
  const h = hosts.get(panel)
  if (h === undefined || h.visible === visible) return
  h.visible = visible
  pauseAll()
  recomputeGpu()
}
