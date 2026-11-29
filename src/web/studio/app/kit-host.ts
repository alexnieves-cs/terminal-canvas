/**
 * Stage 1 prototype (M702). Hosts one kit panel: a sandboxed frame, one
 * MessagePort, and the supervisor. The host is the kit's only way out, so it
 * is also where the rules hold:
 * - the frame's sandbox is exactly `allow-scripts` (checked on every mount);
 * - the page's CSP is the kit CSP (connect-src 'none'), set by the build;
 * - a value a kit sends must be on a declared output and pass its type, or
 *   it is refused, and 20 refusals in a row count as a crash;
 * - a kit that throws, hangs (3 missed pings) or never says ready is torn
 *   down and restarted after 1, 2 then 4 s, and after 3 crashes in a minute
 *   it stops and says so. The other kits never wait on it.
 * - at most SUPERVISION.maxStarting frames start at once. Panels of one kit
 *   share a process, so seven Scene panels loading three.js together would
 *   all miss the 5 s ready deadline and restart together; a queued panel's
 *   deadline starts when its frame mounts.
 * - a gpu-heavy kit starts only with a slot in the GPU budget (kit-gpu.ts).
 *   Without one it waits unmounted, holding no context, the way a terminal
 *   over the live budget is a card; one that loses its slot after drawing
 *   pauses on its last frame.
 */
import { KIT_SANDBOX, kitAllow, kitFrameUrl, sandboxIsTight } from '@shared/studio/kit-sandbox'
import { stepKit, OFF, SUPERVISION, type KitEvent } from '@shared/studio/kit-supervisor'
import { checkValue } from '@shared/studio/port-types'
import type { KitAsk, KitManifest } from '@shared/studio/kit-manifest'
import { studio } from './model'
import { emit, isRunning, refusedBy, sink } from './bus'

const originsMeta = document.querySelector('meta[name="tc-kit-origins"]')?.getAttribute('content') ?? ''
export const KIT_ORIGINS: Record<string, string> = originsMeta ? JSON.parse(originsMeta) : {}
const WEB_BASE = new URL('./', location.href).href

export const hosts = new Map<string, KitHost>()
let pending = 0

// Start slots: hosts waiting to mount, and hosts mounted but not yet ready.
const startQueue: KitHost[] = []
const starting = new Set<KitHost>()
/** When a panel of each kit last stopped starting (ready, crashed or gone). */
const startEnded = new Map<string, number>()
function sharedAt(h: KitHost): number | undefined {
  if ([...starting].some((o) => o !== h && o.kit.name === h.kit.name)) return Date.now()
  return startEnded.get(h.kit.name)
}
function leaveStart(h: KitHost): void {
  if (starting.has(h)) startEnded.set(h.kit.name, Date.now())
  const i = startQueue.indexOf(h)
  if (i >= 0) startQueue.splice(i, 1)
  starting.delete(h)
}
let pumping = false
function pumpStarts(): void {
  if (pumping) return
  pumping = true
  try {
    const drawing = studio.get().gpu.drawing
    for (let i = 0; i < startQueue.length && starting.size < SUPERVISION.maxStarting;) {
      const h = startQueue[i]
      // A gpu-heavy kit waits in the queue, unmounted and untimed, until it has a GPU slot.
      if (h.heavy && !drawing.includes(h.panel)) { i++; continue }
      // Panels of one kit share a process: one of them starts at a time.
      if ([...starting].some((o) => o.kit.name === h.kit.name)) { i++; continue }
      startQueue.splice(i, 1)
      starting.add(h)
      h.mount()
      h.step({ e: 'mounted' })
    }
  } finally { pumping = false }
}
/** Read-only, for the live check: how many frames are starting and waiting. */
export function startSlots(): { starting: number; waiting: number } { return { starting: starting.size, waiting: startQueue.length } }

export class KitHost {
  frame: HTMLIFrameElement | null = null
  port: MessagePort | null = null
  private n = 0
  private replies = new Map<string, (t: string) => void>()
  private paused = false
  readonly heavy: boolean

  constructor(readonly panel: string, readonly kit: KitManifest, private box: HTMLElement) {
    this.heavy = kit.asks.includes('gpu-heavy')
    hosts.set(panel, this)
    sink(panel, (port, v, transfer) => {
      if (!this.port || this.paused) { for (const t of transfer ?? []) (t as ImageBitmap).close?.(); return }
      this.port.postMessage({ t: 'in', port, v }, transfer ?? [])
    })
  }

  step(ev: KitEvent): void {
    const s = studio.get()
    const r = stepKit(s.runs[this.panel] ?? OFF, ev, Date.now())
    if (r.run !== s.runs[this.panel]) studio.set((st) => ({ ...st, runs: { ...st.runs, [this.panel]: r.run } }))
    if (r.action === 'mount') {
      // Take a place in the start queue; pumpStarts mounts the frame when a slot is free.
      this.unmount()
      leaveStart(this)
      startQueue.push(this)
    } else if (r.action === 'unmount') this.unmount()
    if (r.run.state !== 'starting') leaveStart(this)
    pumpStarts()
  }

  mount(): void {
    this.unmount()
    const granted = (studio.get().switches.granted[this.kit.name] ?? []) as KitAsk[]
    const f = document.createElement('iframe')
    f.className = 'kitframe'
    f.setAttribute('sandbox', KIT_SANDBOX)
    const allow = kitAllow(this.kit, granted)
    f.setAttribute('allow', allow || "camera 'none'; microphone 'none'; geolocation 'none'")
    f.setAttribute('title', `${this.kit.title} kit`)
    f.setAttribute('referrerpolicy', 'no-referrer')
    if (!sandboxIsTight(f.getAttribute('sandbox') ?? '')) throw new Error('kit sandbox is not tight')
    f.src = kitFrameUrl(this.kit, { web: WEB_BASE, origins: KIT_ORIGINS }, this.panel)
    // Hand over the port when the runtime says hello (see onHello), or at load if it never does.
    f.addEventListener('load', () => this.connect(f), { once: true })
    this.frame = f
    this.box.replaceChildren(f)
  }

  /** Hand the frame its one port. Once per frame, and only to the frame this host mounted. */
  connect(f: HTMLIFrameElement): void {
    if (this.frame !== f || !f.contentWindow || this.port) return
    const ch = new MessageChannel()
    this.port = ch.port1
    ch.port1.onmessage = (e) => this.onMessage(e.data)
    f.contentWindow.postMessage({ tc: 'init', kit: this.kit.name }, '*', [ch.port2])
    if (this.paused) ch.port1.postMessage({ t: 'pause', on: true })
  }

  /** True when a message came from this host's own frame. */
  owns(source: MessageEventSource | null): boolean { return !!this.frame && source === this.frame.contentWindow }

  unmount(): void {
    this.port?.close()
    this.port = null
    this.frame?.remove()
    this.frame = null
    for (const r of this.replies.values()) r('the kit stopped')
    this.replies.clear()
  }

  private onMessage(m: { t?: string; port?: string; v?: unknown; n?: number; msg?: string; text?: string; id?: string }): void {
    switch (m.t) {
      case 'ready': this.step({ e: 'ready' }); break
      case 'pong': this.step({ e: 'pong' }); break
      case 'error': this.step({ e: 'error', reason: String(m.msg ?? 'error').slice(0, 120) }); break
      case 'status': studio.set((s) => ({ ...s, status: { ...s.status, [this.panel]: String(m.text ?? '').slice(0, 80) } })); break
      case 'out': {
        const type = m.port ? this.kit.outputs[m.port] : undefined
        if (!type || !checkValue(type, m.v)) { refusedBy.set(this.panel, (refusedBy.get(this.panel) ?? 0) + 1); this.step({ e: 'refused' }); break }
        if (emit({ panel: this.panel, port: m.port as string }, m.v)) this.step({ e: 'accepted' })
        break
      }
      case 'verb-reply': { const r = m.id ? this.replies.get(m.id) : undefined; if (r && m.id) { this.replies.delete(m.id); r(String(m.text ?? '').slice(0, 300)) } break }
    }
  }

  tick(): void {
    // A host still waiting for a start slot has no frame and no deadline yet.
    if (startQueue.includes(this)) return
    this.port?.postMessage({ t: 'ping', n: ++this.n })
    this.step({ e: 'tick', sharedAt: sharedAt(this) })
  }

  pause(on: boolean): void {
    if (on === this.paused) return
    this.paused = on
    this.port?.postMessage({ t: 'pause', on })
  }

  verb(name: string, args: string[]): Promise<string> {
    if (!this.port) return Promise.resolve(`${this.kit.title} is not running`)
    const id = `v${++pending}`
    return new Promise((res) => {
      this.replies.set(id, res)
      this.port?.postMessage({ t: 'verb', id, name, args })
      setTimeout(() => { if (this.replies.delete(id)) res('no answer in 2 s') }, 2000)
    })
  }

  dispose(): void {
    leaveStart(this)
    this.unmount()
    sink(this.panel, null)
    hosts.delete(this.panel)
    pumpStarts()
  }
}

// One clock for every kit: pings, start timeouts, backoff ends.
setInterval(() => { for (const h of hosts.values()) h.tick() }, 1000)

// A kit runtime's hello: hand over the port now rather than at load. The message carries nothing,
// and only the frame a host mounted can get that host's port.
addEventListener('message', (e: MessageEvent) => {
  if ((e.data as { tc?: string } | null)?.tc !== 'hello') return
  for (const h of hosts.values()) if (h.owns(e.source) && h.frame) { h.connect(h.frame); return }
})

// A kit outside the running set (off-screen, and nothing live downstream) gets
// a pause message and receives nothing until it is needed again. So does a
// gpu-heavy kit over the GPU budget (kit-gpu.ts): it keeps its last frame.
studio.sub(() => {
  const paused = studio.get().gpu.paused
  for (const h of hosts.values()) h.pause(!isRunning(h.panel) || paused.includes(h.panel))
  pumpStarts()
})
