import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createServer, type Server } from 'node:https'
import { BlockList, type Socket } from 'node:net'
import { PAIR_TTL_MS, type PairedPhone } from '../shared/phone-door'
import type { PhoneBook, PhoneKey } from './phone-book'

/**
 * M1310. THE DOOR ON YOUR OWN NETWORK. A small HTTPS server that answers a
 * paired phone and refuses everybody else.
 *
 * Each rule has an attacker behind it, and `verify:one-phone` plays each one:
 *
 * - **HTTPS only**, with the certificate the person put on the phone
 *   (`phone-cert.ts`). There is no plain port, not even to send somebody on:
 *   whoever is in the middle would answer that one first.
 * - **One address, one range.** It listens on the network it was turned on for and
 *   drops anybody whose address is outside it.
 * - **`Host` must be the Mac's own name.** A page elsewhere can point its own
 *   name at this Mac (DNS rebinding); the browser then still says that name.
 * - **A write must come from the door's own page**, by `Origin`, exactly.
 *   Another server on this Mac shares its name and differs only by port, so to a browser it is the same site.
 * - **A closed list of routes.** What is not in `route` does not exist. No path
 *   from a request ever reaches a file.
 * - **One code at a time**, 160 random bits, once, for two minutes. It is spent
 *   before the answer leaves. A wrong guess costs the guesser's address a try and
 *   never costs the person their code.
 * - **A key is two halves, and one alone is nothing.** A cookie the page cannot
 *   read (`HttpOnly`, `Secure`, `__Host-`), and a word the page keeps and sends in a header.
 *   A cookie goes to every port of a name: a site an agent runs on this same Mac, opened
 *   on the phone, is handed it, and could then answer for the person. The word is
 *   kept by origin, port and all, so that site never sees it. Both are looked up on every
 *   request, so Remove works from the next one on.
 *
 * No Strict-Transport-Security: that header covers every port of a name, and
 * this name is the Mac's, so the person's phone would stop opening the
 * sites they are building on it, for a year, with no word why.
 */
export interface DoorPage { type: 'html' | 'js' | 'css' | 'json' | 'png' | 'svg' | 'woff2'; body: string | Buffer }
export type DoorAnswer = { status: 200 | 400 | 404 | 409 | 503; body: unknown }

export interface PhoneDoorDeps {
  book: Pick<PhoneBook, 'phones' | 'add' | 'whose' | 'holds' | 'remove'>
  now: () => number
  /** Milliseconds that no clock setting moves. */
  ticks: () => number
  /** The page's own files by path, asked for only when somebody knocks. They hold nothing private, because they are what an unpaired phone gets. */
  pages: () => ReadonlyMap<string, DoorPage>
  /** What a paired phone may ask and do, by `METHOD /path`. Nothing else is reachable. */
  verbs?: ReadonlyMap<string, (phone: PairedPhone, body: unknown) => Promise<DoorAnswer> | DoorAnswer>
  /** A phone paired or left, or a code was used up. */
  onChanged: () => void
}

export interface DoorPlace { address: string; port: number; host: string; range: { base: string; prefix: number }; cert: string; key: string }

export interface PhoneDoor {
  /** Resolves once it listens; rejects when it cannot. */
  open(place: DoorPlace): Promise<void>
  /** Hangs up on everybody and stops, now. The code goes with it. */
  close(): Promise<void>
  isOpen(): boolean
  /** A new code in place of any other. */
  offer(): { code: string; expiresAt: number }
  offered(): { code: string; expiresAt: number } | null
  withdraw(): void
}

export const COOKIE = '__Host-tc-phone'
export const WORD = 'x-tc-phone'
const BODY_MAX = 4096
/** Per address: codes tried, and anything asked without a key, a minute. */
export const TRIES_A_MINUTE = 10
export const STRANGER_A_MINUTE = 120
/** What somebody without a key gets. The line is closed with it: they have no use for it. */
const HANG_UP_AFTER: ReadonlySet<number> = new Set([401, 403, 421, 429])
const SOCKETS = 64
const SOCKETS_EACH = 12

const TYPES: Record<DoorPage['type'], string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2'
}
/** Everything the page may do is spelled out; it can reach only the door it came from. */
const HEADERS: Record<string, string> = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; manifest-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), payment=()'
}

/** What a phone calls itself, as one of a few words. Nothing it sends is kept as it was sent. */
export function phoneName(agent: string | undefined): string {
  if (/\biPhone\b/.test(agent ?? '')) return 'iPhone'
  if (/\biPad\b/.test(agent ?? '')) return 'iPad'
  if (/\bAndroid\b/.test(agent ?? '')) return /\bMobile\b/.test(agent ?? '') ? 'Android phone' : 'Android tablet'
  // An iPad says it is a Mac unless asked for the mobile site.
  return /\bMacintosh\b/.test(agent ?? '') ? 'iPad or Mac' : 'Browser'
}

const HALF = /^[A-Za-z0-9_-]{43}$/
const cookieIn = (headers: IncomingMessage['headers']): string | null => {
  const found = (headers.cookie ?? '').split(';').map((c) => c.trim()).filter((c) => c.startsWith(`${COOKIE}=`))
  const cookie = found[0]?.slice(COOKIE.length + 1) ?? ''
  return found.length === 1 && HALF.test(cookie) ? cookie : null
}
const keyIn = (headers: IncomingMessage['headers']): PhoneKey | null => {
  const cookie = cookieIn(headers), word = headers[WORD]
  return cookie !== null && typeof word === 'string' && HALF.test(word) ? { cookie, word } : null
}
const same = (a: string, b: string): boolean => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

/** How many times each address did something in the last minute. */
function counter(max: number, now: () => number): (who: string) => boolean {
  let since = 0
  const seen = new Map<string, number>()
  return (who) => {
    if (now() - since >= 60_000 || now() < since) { seen.clear(); since = now() }
    const n = (seen.get(who) ?? 0) + 1
    seen.set(who, n)
    return n <= max
  }
}

async function bodyOf(req: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req as AsyncIterable<Buffer>) {
    size += part.length
    if (size > BODY_MAX) throw new Error('too long')
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}

export function createPhoneDoor(deps: PhoneDoorDeps): PhoneDoor {
  let server: Server | null = null
  let place: DoorPlace | null = null
  let code: { code: string; expiresAt: number; end: number } | null = null
  /**
   * Every line that is open, oldest first, and whether a paired phone has spoken on it. Named by where it comes from:
   * a request knows the TLS socket and 'connection' hands over the bare one under it, which are two objects.
   */
  const sockets = new Map<string, { socket: Socket; known: boolean }>()
  const lineOf = (s: Socket): string => `${s.remoteAddress} ${s.remotePort}`
  const mayTry = counter(TRIES_A_MINUTE, deps.now)
  const mayAsk = counter(STRANGER_A_MINUTE, deps.now)
  /** Both must have time left: the Mac's clock can be set back, and the other one may stand still while the Mac sleeps. */
  const live = (): { code: string; expiresAt: number } | null => {
    if (code === null) return null
    const left = Math.min(code.expiresAt - deps.now(), code.end - deps.ticks())
    if (left <= 0) { code = null; return null }
    return { code: code.code, expiresAt: Math.round(deps.now() + left) }
  }

  const send = (res: ServerResponse, status: number, body: unknown, more: Record<string, string> = {}): void => {
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...(HANG_UP_AFTER.has(status) ? { Connection: 'close' } : {}), ...more })
    res.end(JSON.stringify(body))
  }
  /** One answer for everybody the door does not know, whatever they asked for, so it tells them nothing. */
  const stranger = (res: ServerResponse): void => send(res, 401, { error: 'not-paired' })

  const pair = (req: IncomingMessage, res: ServerResponse, body: unknown): void => {
    const said = (body as { code?: unknown } | null)?.code
    const offer = live()
    if (typeof said !== 'string' || offer === null || !same(said, offer.code)) return send(res, 403, { error: 'code' })
    code = null
    // The phone it already was, known by the half its browser kept: Safari clears the page's half after a week unused, and each time would add one more phone to the list.
    const kept = cookieIn(req.headers), was = kept === null ? null : deps.book.holds(kept)
    let added: ReturnType<PhoneBook['add']>
    try { added = deps.book.add(phoneName(req.headers['user-agent']), was?.id) } catch { deps.onChanged(); return send(res, 503, { error: 'not-saved' }) }
    deps.onChanged()
    if (added === null) return send(res, 409, { error: 'full' })
    send(res, 200, { phone: added.phone.name, word: added.key.word }, { 'Set-Cookie': `${COOKIE}=${added.key.cookie}; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Strict` })
  }

  const route = async (req: IncomingMessage, res: ServerResponse, at: DoorPlace, from: string): Promise<void> => {
    const home = `${at.host}:${at.port}`
    if (req.headers.host?.toLowerCase() !== home) return send(res, 421, { error: 'host' })
    const method = req.method ?? '', path = req.url ?? ''
    const site = req.headers['sec-fetch-site']
    const key = keyIn(req.headers)
    const phone = key === null ? null : deps.book.whose(key)
    const line = sockets.get(lineOf(req.socket))
    if (phone !== null && line !== undefined) line.known = true
    if (phone === null && !mayAsk(from)) return send(res, 429, { error: 'slow' })

    if (method === 'GET') {
      const page = deps.pages().get(path)
      if (page !== undefined) {
        res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[page.type] })
        res.end(page.body)
        return
      }
    } else if (method === 'POST') {
      if (req.headers.origin !== `https://${home}` || (site !== undefined && site !== 'same-origin')) return send(res, 403, { error: 'origin' })
      if (req.headers['content-type']?.split(';')[0]!.trim().toLowerCase() !== 'application/json') return send(res, 415, { error: 'type' })
    } else return send(res, 405, { error: 'method' }, { Allow: 'GET, POST' })

    const pairing = method === 'POST' && path === '/api/pair'
    if (pairing && !mayTry(from)) return send(res, 429, { error: 'slow' })
    if (!pairing && phone === null) return stranger(res)
    let body: unknown
    if (method === 'POST') try { body = await bodyOf(req) } catch { return send(res, 400, { error: 'body' }, { Connection: 'close' }) }
    // The door may have been shut, or this phone removed, while its body was still arriving.
    if (place !== at) { req.socket.destroy(); return }
    if (pairing) return pair(req, res, body)
    if (phone === null || !deps.book.phones().some((p) => p.id === phone.id)) return stranger(res)

    if (method === 'GET' && path === '/api/me') return send(res, 200, { phone: phone.name })
    if (method === 'POST' && path === '/api/leave') {
      try { deps.book.remove(phone.id) } catch { /* it is out for now; the Mac's list says what is written */ }
      deps.onChanged()
      return send(res, 200, {}, { 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict` })
    }
    const verb = deps.verbs?.get(`${method} ${path}`)
    if (verb === undefined) return send(res, 404, { error: 'nothing-here' })
    const answer = await verb(phone, body)
    // Removed while it was being worked out: it is not told.
    if (!deps.book.phones().some((p) => p.id === phone.id)) return stranger(res)
    send(res, answer.status, answer.body)
  }

  const close = async (): Promise<void> => {
    code = null
    place = null
    const s = server
    server = null
    for (const { socket } of sockets.values()) socket.destroy()
    sockets.clear()
    if (s !== null) await new Promise<void>((done) => { s.close(() => done()) })
  }

  return {
    async open(next) {
      await close()
      const allowed = new BlockList()
      allowed.addSubnet(next.range.base, next.range.prefix, 'ipv4')
      const s = createServer({ cert: next.cert, key: next.key, minVersion: 'TLSv1.2', maxHeaderSize: 8192, handshakeTimeout: 5000, requestTimeout: 10_000, headersTimeout: 5000, connectionsCheckingInterval: 2000, keepAliveTimeout: 15_000 }, (req, res) => {
        route(req, res, next, req.socket.remoteAddress ?? '').catch(() => {
          // No words: what went wrong here is for nobody on the network.
          if (!res.headersSent) send(res, 503, { error: 'mac' })
          else res.destroy()
        })
      })
      // 'connection' is the bare socket, before anybody has said anything.
      s.on('connection', (socket: Socket) => {
        const from = socket.remoteAddress ?? ''
        const mine = [...sockets.values()].filter((x) => x.socket.remoteAddress === from).length
        if (place !== next || !allowed.check(from, 'ipv4') || mine >= SOCKETS_EACH) { socket.destroy(); return }
        // Full: the one who has waited longest without a key goes, so several neighbours holding every line cannot keep a phone out.
        if (sockets.size >= SOCKETS) {
          const idle = [...sockets].find(([, l]) => !l.known)
          if (idle === undefined) { socket.destroy(); return }
          sockets.delete(idle[0])
          idle[1].socket.destroy()
        }
        const name = lineOf(socket)
        sockets.set(name, { socket, known: false })
        socket.once('close', () => { if (sockets.get(name)?.socket === socket) sockets.delete(name) })
        socket.on('error', () => { /* a phone that walked away */ })
      })
      s.on('tlsClientError', () => { /* a phone that does not trust the certificate yet */ })
      await new Promise<void>((done, fail) => {
        s.once('error', fail)
        s.listen({ host: next.address, port: next.port, exclusive: true }, () => { s.off('error', fail); done() })
      })
      s.on('error', () => { void close() })
      server = s
      place = next
    },
    close,
    isOpen: () => server !== null,
    offer() {
      code = { code: randomBytes(20).toString('base64url'), expiresAt: deps.now() + PAIR_TTL_MS, end: deps.ticks() + PAIR_TTL_MS }
      return { code: code.code, expiresAt: code.expiresAt }
    },
    offered: live,
    withdraw() { code = null }
  }
}
