import type { KitAsk, KitManifest } from './kit-manifest'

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

/** The frame's permissions policy: only what the person granted, and only for the frame itself. */
export function kitAllow(kit: KitManifest, granted: readonly KitAsk[]): string {
  const parts: string[] = []
  if (kit.asks.includes('microphone') && granted.includes('microphone')) parts.push("microphone 'src'")
  if (kit.asks.includes('camera') && granted.includes('camera')) parts.push("camera 'src'")
  return parts.join('; ')
}

/**
 * Where a kit's page lives. In the app: its own scheme host, one site per
 * kit. In the web demo the page has one origin to give, so `origins` may map
 * a kit to a host (serve-studio gives each kit its own <kit>.localhost site);
 * otherwise kits share the demo's origin and say so.
 */
export function kitFrameUrl(kit: Pick<KitManifest, 'name' | 'panel'>, base: { app: true } | { web: string; origins?: Record<string, string> }, instance: string): string {
  const q = `?i=${encodeURIComponent(instance)}`
  if ('app' in base) return `tc-kit://${kit.name}/${kit.panel.entry}${q}`
  const origin = base.origins?.[kit.name]
  const root = origin ? `${origin.replace(/\/$/, '')}/` : base.web
  return `${root}kits/${kit.name}/${kit.panel.entry}${q}`
}

/** True when `sandbox` is exactly the kit token set: the check the host runs on every frame it mounts. */
export function sandboxIsTight(sandbox: string): boolean {
  const toks = sandbox.trim().split(/\s+/).filter(Boolean)
  return toks.length === 1 && toks[0] === KIT_SANDBOX && !toks.some((t) => FORBIDDEN_SANDBOX.includes(t))
}
