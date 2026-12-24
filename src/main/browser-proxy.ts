import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http'
import { BlockList, connect, isIP, type Socket } from 'node:net'
import type { SiteVerdict } from '../shared/browser-agent'

/**
 * M1200. THE ONLY WAY OUT OF AN AGENT'S BROWSER.
 *
 * Each browser is told to send everything through one of these, on its own loopback port. The browser's own request
 * hook refuses first and knows more (a page or a picture?); this is the wall behind it. It dials the address main
 * chose rather than the name a page wrote, and it asks again for every connection, because a port can change hands.
 * A web socket opened by a service worker never reached that hook when it was tried, and was stopped here.
 */
export interface BrowserProxyDeps {
  judge: (url: string) => Promise<SiteVerdict>
  lookup: (host: string) => Promise<readonly string[]>
  /** A site on the list that gave no answer, and why. What the browser itself is told is a code. */
  unreached?: (site: string, why: string) => void
}

export interface BrowserProxy {
  port: number
  /** Cut every open connection: a site was taken off the list. */
  drop(): void
  close(): Promise<void>
}

const here = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) here.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 127], ['::', 96], ['::ffff:0:0:0', 96], ['64:ff9b:1::', 48], ['fec0::', 10], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2002::', 16]] as const) here.addSubnet(net, bits, 'ipv6')

/** This machine, this network, or nowhere: a name on the internet has no business leading here. */
export function isNearAddress(ip: string): boolean {
  const family = isIP(ip)
  return family === 0 || here.check(ip, family === 6 ? 'ipv6' : 'ipv4')
}

const HOP = new Set(['connection', 'proxy-connection', 'proxy-authorization', 'proxy-authenticate', 'keep-alive', 'te', 'trailer', 'upgrade'])

/** Raw headers without the ones that belong to this hop, keeping repeats (two `set-cookie` lines are two cookies). */
function onward(raw: readonly string[]): string[] {
  const named = new Set<string>()
  for (let i = 0; i < raw.length; i += 2) if (raw[i].toLowerCase() === 'connection') for (const n of raw[i + 1].split(',')) named.add(n.trim().toLowerCase())
  const out: string[] = []
  for (let i = 0; i < raw.length; i += 2) if (!HOP.has(raw[i].toLowerCase()) && !named.has(raw[i].toLowerCase())) out.push(raw[i], raw[i + 1])
  return out
}

export async function createBrowserProxy(deps: BrowserProxyDeps): Promise<BrowserProxy> {
  const sockets = new Set<Socket>()
  const keep = (s: Socket): Socket => {
    sockets.add(s)
    s.on('close', () => sockets.delete(s))
    s.on('error', () => s.destroy())
    return s
  }
  let closed = false

  /** A connected socket to where this address really is, or why not. */
  const reach = async (urls: readonly string[]): Promise<Socket | string> => {
    let ok: Extract<SiteVerdict, { kind: 'ok' }> | undefined
    for (const url of urls) {
      const v = await deps.judge(url)
      if (v.kind === 'ok') { ok = v; break }
    }
    if (ok === undefined) return 'not on this room\'s list'
    const u = new URL(ok.site)
    const failed = (why: string): string => { deps.unreached?.(ok.site, why); return why }
    let addresses: readonly string[]
    let port: number
    if (ok.dial !== undefined) {
      addresses = ok.dial.host === 'localhost' ? ['127.0.0.1', '::1'] : [ok.dial.host]
      port = ok.dial.port
    } else {
      const found = await deps.lookup(u.hostname).catch(() => [])
      addresses = found.filter((ip) => !isNearAddress(ip))
      if (addresses.length === 0) return failed(found.length === 0 ? 'no such site' : 'that name leads back to this computer or its network')
      port = u.port !== '' ? Number(u.port) : u.protocol === 'https:' ? 443 : 80
    }
    for (const host of addresses.slice(0, 4)) {
      if (closed) break
      const socket = await new Promise<Socket | null>((resolve) => {
        const s = keep(connect({ host, port }))
        const late = setTimeout(() => { s.destroy(); resolve(null) }, 10_000)
        s.once('connect', () => { clearTimeout(late); resolve(s) })
        s.once('close', () => { clearTimeout(late); resolve(null) })
      })
      if (socket !== null) return socket
    }
    return failed('nothing answered there')
  }

  const refuse = (res: ServerResponse, code: number, why: string): void => {
    if (res.headersSent) { res.destroy(); return }
    // Its own reason: a bad one from the site is still on `res` after a throw, and would throw again.
    res.writeHead(code, 'Refused', { 'content-type': 'text/plain', connection: 'close' })
    res.end(`${why}\n`)
  }

  const server = createServer({ maxHeaderSize: 65536 }, (req: IncomingMessage, res) => {
    void (async () => {
      const url = req.url ?? ''
      if (!/^http:\/\//i.test(url)) { refuse(res, 400, 'not a request for a site'); return }
      const socket = await reach([url])
      if (typeof socket === 'string') { refuse(res, socket.startsWith('not on') ? 403 : 502, socket); return }
      const u = new URL(url)
      const up = request({
        createConnection: () => socket, method: req.method, path: `${u.pathname}${u.search}`, headers: onward(req.rawHeaders) as unknown as undefined
      }, (back) => {
        // A site can answer 099, or with a reason no server may send on. Out here a throw would be the app's own.
        try { res.writeHead(back.statusCode ?? 502, back.statusMessage, onward(back.rawHeaders)) } catch { back.destroy(); refuse(res, 502, 'the site answered with something that is not a web page'); return }
        back.pipe(res)
        back.on('error', () => res.destroy())
      })
      up.on('error', () => refuse(res, 502, 'the site closed the connection'))
      res.on('close', () => { up.destroy(); socket.destroy() })
      req.pipe(up)
    })().catch(() => refuse(res, 502, 'it could not be asked for'))
  })
  server.on('connection', keep)
  server.on('clientError', (_e, s) => s.destroy())
  server.on('connect', (req: IncomingMessage, client: Socket, head: Buffer) => {
    void (async () => {
      const target = req.url ?? ''
      // A tunnel names no scheme. A plain web socket is tunnelled too, so either kind of site on the list will do.
      const socket = await reach([`https://${target}`, `http://${target}`])
      if (typeof socket === 'string') { client.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n'); return }
      client.on('close', () => socket.destroy())
      socket.on('close', () => client.destroy())
      if (client.destroyed) { socket.destroy(); return }
      client.write('HTTP/1.1 200 Connection established\r\n\r\n')
      if (head.length > 0) socket.write(head)
      client.pipe(socket)
      socket.pipe(client)
    })().catch(() => client.destroy())
  })
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve()) })
  const address = server.address()
  const drop = (): void => { for (const s of [...sockets]) s.destroy() }
  return {
    port: typeof address === 'object' && address !== null ? address.port : 0,
    drop,
    close: async () => {
      closed = true
      drop()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }
}
