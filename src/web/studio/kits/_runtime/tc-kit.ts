/**
 * Stage 1 prototype (M702). The runtime every kit panel loads first, as
 * `tc-kit.js` from its own folder. It is the whole API a kit sees:
 *
 *   tc.input(port, fn)        fn(value) when a wire delivers to an input
 *   tc.send(port, value)      send on an output; the host checks the type
 *   tc.verb(name, fn)         `tc <space> <name> ...` lands here; fn(args) returns a reply line, or a promise of one
 *   tc.status(text)           the panel header's status words
 *   tc.size                   { w, h } of the panel body, kept current
 *   tc.onResize(fn)           fn(w, h)
 *   tc.onPause(fn)            fn(paused): the panel went dormant or woke
 *   tc.ready()                say the panel is drawn; the host waits 5 s for it
 *
 * The frame is sandboxed (allow-scripts only) and its CSP has
 * connect-src 'none', so this runtime is also the only way out: one
 * MessagePort to the host, handed over in the first message. Messages from
 * anything but the parent window are ignored.
 *
 * The runtime says hello to the parent's origin as soon as it runs, so the
 * host hands over the port without waiting for the frame's load event (which
 * waits for every image a kit starts loading). Without a parent origin to
 * address, it says nothing and the host hands the port over at load.
 */

type Fn<A extends unknown[]> = (...a: A) => void
interface TcApi {
  input(port: string, fn: Fn<[unknown]>): void
  send(port: string, value: unknown, transfer?: Transferable[]): void
  verb(name: string, fn: (args: string[]) => string | void | Promise<string | void>): void
  status(text: string): void
  size: { w: number; h: number }
  onResize(fn: Fn<[number, number]>): void
  onPause(fn: Fn<[boolean]>): void
  ready(): void
  paused: boolean
  kit: string
}

;(() => {
  let port: MessagePort | null = null
  const inputs = new Map<string, Fn<[unknown]>>()
  const verbs = new Map<string, (args: string[]) => string | void | Promise<string | void>>()
  const resize: Fn<[number, number]>[] = []
  const pause: Fn<[boolean]>[] = []
  const queue: Array<[unknown, Transferable[]]> = []
  const post = (m: unknown, t: Transferable[] = []): void => { if (port) port.postMessage(m, t); else queue.push([m, t]) }
  const fail = (msg: string): void => post({ t: 'error', msg: String(msg).slice(0, 300) })

  const tc: TcApi = {
    input: (p, fn) => { inputs.set(p, fn) },
    send: (p, value, transfer = []) => post({ t: 'out', port: p, v: value }, transfer),
    verb: (n, fn) => { verbs.set(n, fn) },
    status: (text) => post({ t: 'status', text: String(text).slice(0, 80) }),
    size: { w: innerWidth, h: innerHeight },
    onResize: (fn) => { resize.push(fn) },
    onPause: (fn) => { pause.push(fn) },
    ready: () => post({ t: 'ready' }),
    paused: false,
    kit: ''
  }
  ;(window as unknown as { tc: TcApi }).tc = tc

  addEventListener('error', (e) => fail(e.message || 'error'))
  addEventListener('unhandledrejection', (e) => fail(String((e as PromiseRejectionEvent).reason)))
  addEventListener('resize', () => { tc.size = { w: innerWidth, h: innerHeight }; for (const f of resize) f(innerWidth, innerHeight) })

  addEventListener('message', (e: MessageEvent) => {
    if (e.source !== parent || port) return
    const d = e.data as { tc?: string; kit?: string }
    if (!d || d.tc !== 'init' || !e.ports[0]) return
    port = e.ports[0]
    tc.kit = String(d.kit ?? '')
    port.onmessage = (ev: MessageEvent) => {
      const m = ev.data as { t: string; port?: string; v?: unknown; n?: number; on?: boolean; id?: string; name?: string; args?: string[] }
      if (m.t === 'ping') { port?.postMessage({ t: 'pong', n: m.n }); return }
      if (m.t === 'in' && m.port) {
        const fn = inputs.get(m.port)
        if (fn) { try { fn(m.v) } catch (err) { fail(err instanceof Error ? err.message : String(err)) } }
        return
      }
      if (m.t === 'pause') { tc.paused = !!m.on; for (const f of pause) f(!!m.on); return }
      if (m.t === 'verb' && m.name) {
        const fn = verbs.get(m.name)
        const answer = (text: unknown): void => { port?.postMessage({ t: 'verb-reply', id: m.id, text: text === undefined || text === null ? 'done' : String(text) }) }
        const wrong = (err: unknown): void => answer(`error: ${err instanceof Error ? err.message : String(err)}`)
        if (!fn) { answer(`no verb ${m.name}`); return }
        let reply: unknown
        try { reply = fn(m.args ?? []) } catch (err) { wrong(err); return }
        // A verb may answer later with a promise; the host still gives up after 2 s.
        if (reply !== null && typeof reply === 'object' && typeof (reply as PromiseLike<unknown>).then === 'function') (reply as PromiseLike<unknown>).then(answer, wrong)
        else answer(reply)
      }
    }
    for (const [m, t] of queue.splice(0)) port.postMessage(m, t)
  })
  const parentOrigin = location.ancestorOrigins?.[0]
  if (parentOrigin && parentOrigin !== 'null') parent.postMessage({ tc: 'hello' }, parentOrigin)
})()
