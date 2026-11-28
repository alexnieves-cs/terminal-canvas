import type { KitAsk, KitManifest } from './kit-manifest'
import { kitFileUrl, kitSource } from '../panel-kits'

/**
 * Stage 1 prototype (M702). How a kit's panel is framed.
 *
 * Every kit panel is an iframe with `sandbox="allow-scripts"` and nothing
 * else, so it runs in an opaque origin: no cookies, no storage shared with
 * the app, no reach into the parent, no popups, no navigation of the top
 * page, no forms. Its own page carries the CSP below, so it cannot open a
 * connection of any kind. Each kit is served from its OWN origin
 * (`tc-kit://<name>/` in the app), which is what gives it its own renderer
 * process: measured in Electron 43, two sandboxed frames on one site share a
 * process (a busy loop in one froze the other for 3 s), and frames on two
 * sites did not (the other's timer gap stayed 51 ms). The host page never
 * stalled in either case.
 *
 * In the app, kits share one site (tc-kit://shared.kits/<name>/) and so one
 * process: a renderer costs 85 to 95 MB, and a site per kit put 30 panels
 * 15% over main's memory. The cost is that a kit that blocks its thread
 * stalls the other kits in that process (never the app). The host restarts
 * the kits a stall caught on their own sites (tc-kit://<name>/) and counts
 * the stall against none of them, so a kit that stalls again does so alone.
 * On the shared site a kit's page is held to its own folder by the CSP
 * header (kitCspHeader), measured: a kit's page could not load another
 * kit's script or image.
 *
 * Pure: the host and the verify suite both build the attributes from here,
 * so what is checked is what is mounted.
 */

/** The only sandbox token a kit frame ever gets. Never allow-same-origin: with it, a frame on our origin could lift the sandbox off itself. */
export const KIT_SANDBOX = 'allow-scripts'

/** Tokens a kit frame must never carry, whatever a manifest or a caller asks. */
export const FORBIDDEN_SANDBOX = ['allow-same-origin', 'allow-top-navigation', 'allow-top-navigation-by-user-activation', 'allow-popups', 'allow-popups-to-escape-sandbox', 'allow-forms', 'allow-modals', 'allow-downloads', 'allow-storage-access-by-user-activation', 'allow-pointer-lock', 'allow-presentation']

/**
 * The kit page's Content Security Policy. `connect-src 'none'` is the
 * no-network promise (fetch, XHR, WebSocket, EventSource, beacon);
 * `default-src 'none'` covers what is not listed; scripts and styles come
 * only from the kit's own folder.
 */
export function kitCsp(): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    "connect-src 'none'",
    "worker-src 'none'",
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'none'"
  ].join('; ')
}

/**
 * The CSP main sends as the header on a kit's HTML in the app: kitCsp with
 * every 'self' narrowed to the kit's own folder. On the shared site 'self'
 * would be every kit; the page's own meta still says 'self', and the
 * browser enforces both, so the narrower one decides.
 */
export function kitCspHeader(name: string, solo: boolean): string {
  return kitCsp().replace(/'self'/g, kitSource(name, solo))
}

/** The frame's permissions policy: only what the person granted, and only for the frame itself. */
export function kitAllow(kit: KitManifest, granted: readonly KitAsk[]): string {
  const parts: string[] = []
  if (kit.asks.includes('microphone') && granted.includes('microphone')) parts.push("microphone 'src'")
  if (kit.asks.includes('camera') && granted.includes('camera')) parts.push("camera 'src'")
  return parts.join('; ')
}

/**
 * Where a kit's page lives. In the app: the shared kit site, or with `solo`
 * the kit's own site. In the web demo the page has one origin to give, so
 * `origins` may map a kit to a host (serve-studio gives each kit its own
 * <kit>.localhost site); otherwise kits share the demo's origin and say so.
 */
export function kitFrameUrl(kit: Pick<KitManifest, 'name' | 'panel'>, base: { app: true; solo?: boolean } | { web: string; origins?: Record<string, string> }, instance: string): string {
  const q = `?i=${encodeURIComponent(instance)}`
  if ('app' in base) return `${kitFileUrl(kit.name, kit.panel.entry, base.solo === true)}${q}`
  const origin = base.origins?.[kit.name]
  const root = origin ? `${origin.replace(/\/$/, '')}/` : base.web
  return `${root}kits/${kit.name}/${kit.panel.entry}${q}`
}

/** True when `sandbox` is exactly the kit token set: the check the host runs on every frame it mounts. */
export function sandboxIsTight(sandbox: string): boolean {
  const toks = sandbox.trim().split(/\s+/).filter(Boolean)
  return toks.length === 1 && toks[0] === KIT_SANDBOX && !toks.some((t) => FORBIDDEN_SANDBOX.includes(t))
}
