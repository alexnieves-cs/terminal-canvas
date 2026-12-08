/**
 * M702. The tc-kit:// scheme: a kit panel's frame loads its files from here.
 *
 *   tc-kit://shared.kits/<name>/<file>   every kit by default: one process
 *   tc-kit://<name>/<file>               a kit on its own, after a stall
 *
 * - Registered as privileged BEFORE app ready (Electron's rule): standard
 *   and secure, so the frame's `'self'` in the kit CSP means its own folder
 *   and relative URLs resolve; CORS on, so an image the kit draws to a
 *   canvas can be read back. Never bypassCSP, never service workers, never
 *   fetch: a kit's CSP says connect-src 'none'.
 * - Served on the DEFAULT session only. The browser pane's partition
 *   (persist:tc-browser) has no handler, so a web page can't load a kit.
 * - Only from a kit root, only for a kit that is ON and passes the kit
 *   rules, only plain files of a few known types, every path through
 *   isInsidePath and a no-link real-path walk. Anything else is a 404.
 * - The kit's HTML carries the kit CSP as a header too, beside its meta,
 *   with 'self' narrowed to the kit's own folder (kitCspHeader): on the
 *   shared site that header is what keeps one kit off another's files.
 *
 * The frame guard (guardKitFrames) keeps kit frames where they belong: a
 * tc-kit:// page loads only into a frame directly under the app's own page,
 * and a kit frame never navigates to anything that is not its own kit.
 */
import { protocol, type WebContents, type WebFrameMain } from 'electron'
import { readFileSync } from 'node:fs'
import { isInsidePath } from '@shared/studio/kit-manifest'
import { kitCspHeader } from '@shared/studio/kit-sandbox'
import { KIT_SCHEME, kitOfUrl } from '@shared/panel-kits'
import { realFileIn, type PanelKits } from './panel-kits'

/** The privileges, named so a check can read them. */
export const KIT_SCHEME_PRIVILEGES = { standard: true, secure: true, corsEnabled: true } as const

/** Call at module scope in index.ts, before app.whenReady(). */
export function registerKitScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: KIT_SCHEME, privileges: { ...KIT_SCHEME_PRIVILEGES } }])
}

/** The file types a kit may serve. Anything else is a 404. */
export const KIT_MIME: Readonly<Record<string, string>> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  woff2: 'font/woff2'
}

const CROSS_ORIGIN_OK = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'woff2'])

export type KitResolution =
  | { kind: 'file'; path: string; headers: Record<string, string> }
  | { kind: 'missing'; why: string }

/**
 * The pure half of the handler: a URL and the kits, to a file and its
 * headers or a reason it is a 404. Exported for verify-app-kits.
 */
export function resolveKitRequest(rawUrl: string, method: string, kits: Pick<PanelKits, 'servingFolder' | 'find'>): KitResolution {
  if (method !== 'GET') return { kind: 'missing', why: 'only GET' }
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return { kind: 'missing', why: 'not a url' }
  }
  if (url.protocol !== `${KIT_SCHEME}:`) return { kind: 'missing', why: 'not tc-kit' }
  const of = kitOfUrl(rawUrl)
  if (of === null || of.name === '') return { kind: 'missing', why: 'not a kit name' }
  const { name, solo } = of
  if (!solo && !url.pathname.startsWith(`/${name}/`)) return { kind: 'missing', why: 'a shared kit path is /<name>/<file>' }
  if (url.username !== '' || url.password !== '' || url.port !== '') return { kind: 'missing', why: 'no user, password or port' }
  // Encoded bytes and backslashes in the PATH are refused outright rather
  // than decoded: %2e%2e and \ are the two ways round a segment check. (The
  // query carries the panel id, encoded by kitFrameUrl, and is never read.)
  const rawPath = rawUrl.split(/[?#]/, 1)[0] ?? ''
  if (rawPath.includes('%') || rawPath.includes('\\')) return { kind: 'missing', why: 'encoded or backslashed path' }
  // A dot segment is refused as written, before URL parsing folds it away.
  if (rawPath.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '').split('/').some((s) => s === '..' || s === '.')) return { kind: 'missing', why: 'dot segment in path' }
  const folder = kits.servingFolder(name)
  if (folder === null) return { kind: 'missing', why: 'kit is missing, failing or off' }
  const entry = kits.find(name)?.kit?.panel.entry ?? 'panel.html'
  const inFolder = solo ? url.pathname.slice(1) : url.pathname.slice(name.length + 2)
  const rel = inFolder === '' ? entry : inFolder
  if (!isInsidePath(rel)) return { kind: 'missing', why: 'path leaves the kit folder' }
  const ext = (/\.([a-z0-9]+)$/i.exec(rel)?.[1] ?? '').toLowerCase()
  const mime = KIT_MIME[ext]
  if (mime === undefined) return { kind: 'missing', why: 'not a kit file type' }
  const path = realFileIn(folder, rel)
  if (path === null) return { kind: 'missing', why: 'no such file, or a link' }
  const headers: Record<string, string> = {
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer'
  }
  if (ext === 'html') headers['Content-Security-Policy'] = kitCspHeader(name, solo)
  if (CROSS_ORIGIN_OK.has(ext)) headers['Access-Control-Allow-Origin'] = '*'
  return { kind: 'file', path, headers }
}

/** Inside app.whenReady(), before the window loads. */
export function installKitProtocol(kits: PanelKits): void {
  protocol.handle(KIT_SCHEME, (request) => {
    const r = resolveKitRequest(request.url, request.method, kits)
    if (r.kind === 'missing') return new Response('not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } })
    try {
      return new Response(readFileSync(r.path), { status: 200, headers: r.headers })
    } catch {
      return new Response('not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    }
  })
}

export type FrameVerdict = 'allow' | 'refuse' | 'pass'

/**
 * Where a subframe may go. `depth` is 1 for a frame directly under the
 * app's own page. `kitAbove` is true when the frame or any frame above it
 * shows a tc-kit page. 'pass' leaves the navigation to the existing rules
 * (the renderer's CSP refuses every other frame).
 */
export function kitFrameVerdict(n: { url: string; isMainFrame: boolean; depth: number; currentUrl: string; kitAbove: boolean }): FrameVerdict {
  if (n.isMainFrame) return 'pass'
  const target = kitOfUrl(n.url)
  if (target !== null) {
    if (n.depth !== 1 || target.name === '') return 'refuse'
    const now = n.currentUrl
    if (now === '' || now === 'about:blank') return 'allow'
    // The same kit only. A kit moving from the shared site to its own after
    // a stall is the host re-mounting it: the same kit, a fresh page.
    return kitOfUrl(now)?.name === target.name ? 'allow' : 'refuse'
  }
  return n.kitAbove ? 'refuse' : 'pass'
}

function frameFacts(frame: WebFrameMain | null | undefined): { depth: number; currentUrl: string; kitAbove: boolean } {
  let depth = 0
  let kitAbove = false
  for (let f = frame ?? null; f !== null && f.parent !== null; f = f.parent) {
    depth += 1
    if (f.url.toLowerCase().startsWith(`${KIT_SCHEME}:`)) kitAbove = true
  }
  return { depth, currentUrl: frame?.url ?? '', kitAbove }
}

/** The app window's subframe guard. One listener; main-frame navigations stay will-navigate's. */
export function guardKitFrames(wc: WebContents): void {
  wc.on('will-frame-navigate', (event) => {
    const facts = frameFacts(event.frame)
    const verdict = kitFrameVerdict({ url: event.url, isMainFrame: event.isMainFrame, ...facts })
    if (verdict === 'refuse') {
      event.preventDefault()
      console.warn(`[kits] refused a frame navigation to ${event.url.slice(0, 80)}`)
    }
  })
}
