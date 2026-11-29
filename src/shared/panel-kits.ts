/**
 * M702. Kits in the app: the shapes main and the renderer share for kit
 * panels. The kit rules themselves (kit.json, the sandbox, the CSP, the
 * supervisor) live in shared/studio and are reused as they are; this file
 * only names what crosses IPC and the control socket.
 *
 * A kit is OFF for every person until they press Turn on in its review
 * sheet. Main keeps the switches (userData/kit-switches.json) and serves a
 * kit's files over tc-kit:// only while it is on. Nothing on the control
 * socket turns a kit on or off.
 */
import type { KitManifest } from './studio/kit-manifest'

/**
 * The scheme a kit panel's frame loads from. Two shapes:
 *
 *   tc-kit://shared.kits/<name>/<file>   every kit, by default: one site,
 *                                         so one renderer process for all kits
 *   tc-kit://<name>/<file>               a kit on its own site and process,
 *                                         after a stall in the shared one
 *
 * The shared host has a dot, which no kit name can have, so the two never
 * collide. On the shared host each kit's page is held to its own folder by
 * the CSP header main sends (kitCspHeader), not by its origin.
 */
export const KIT_SCHEME = 'tc-kit'
export const KIT_SHARED_HOST = 'shared.kits'

/** The kit name rule from kit-manifest.ts, repeated as a guard for IPC and socket input. */
export const KIT_NAME = /^[a-z][a-z0-9-]{1,39}$/

export function isKitName(s: unknown): s is string {
  return typeof s === 'string' && KIT_NAME.test(s)
}

/** A kit file's URL: on the shared site unless `solo`. `file` is relative to the kit folder. */
export function kitFileUrl(name: string, file: string, solo: boolean): string {
  return solo ? `${KIT_SCHEME}://${name}/${file}` : `${KIT_SCHEME}://${KIT_SHARED_HOST}/${name}/${file}`
}

/** The folder a kit's page may load from, as a CSP source: the shared host's `<name>/` path, or the kit's own site. */
export function kitSource(name: string, solo: boolean): string {
  return solo ? `${KIT_SCHEME}://${name}` : `${KIT_SCHEME}://${KIT_SHARED_HOST}/${name}/`
}

/**
 * Which kit a tc-kit URL belongs to, and the path inside its folder ('' for
 * the folder itself). Null when it is not a tc-kit URL; name '' when it is
 * one that names no kit. Reads the URL as written: callers that serve files
 * apply their own path guard first.
 */
export function kitOfUrl(raw: string): { name: string; rel: string; solo: boolean } | null {
  if (!raw.toLowerCase().startsWith(`${KIT_SCHEME}:`)) return null
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return { name: '', rel: '', solo: true }
  }
  if (u.hostname === KIT_SHARED_HOST) {
    const [first = '', ...rest] = u.pathname.replace(/^\//, '').split('/')
    return { name: isKitName(first) ? first : '', rel: rest.join('/'), solo: false }
  }
  return { name: isKitName(u.hostname) ? u.hostname : '', rel: u.pathname.replace(/^\//, ''), solo: true }
}

/** Where a kit folder was found: the app's built kits, or the person's own folder. */
export type KitRootKind = 'built' | 'user'

/** One kit folder as main found it. `kit` is set only when kit.json parsed and every file check passed. */
export interface KitRow {
  name: string
  root: KitRootKind
  kit: KitManifest | null
  /** Why the kit can't be turned on, in plain words. Empty when it can. */
  errors: string[]
  on: boolean
  /** The asks the person accepted when they turned it on. */
  granted: string[]
}

export interface KitListResult {
  kits: KitRow[]
}

/**
 * The review sheet's one write. Only the renderer's sheet sends it, after the
 * person pressed Turn on or Keep off; the socket has no door to it.
 */
export interface KitSetRequest {
  name: string
  on: boolean
}

export type KitSetResult = { ok: true; row: KitRow } | { ok: false; reason: string }

/** `tc kit add <name>`: main asks the renderer to add a panel of an on kit. */
export interface KitAddRequest {
  name: string
}
export type KitAddReply = { kind: 'ok'; id: string } | { kind: 'refused'; reason: string }

/** `tc <space> <verb> [args] [--panel <id>]`: main asks the renderer's host. */
export interface KitVerbRequest {
  /** The kit whose `verbs` declare `space.verb` (main finds it; crash-test declares crash.*). */
  kit: string
  space: string
  verb: string
  args: string[]
  panel?: string
}
export type KitVerbReply = { kind: 'ok'; panel: string; reply: string } | { kind: 'refused'; reason: string }

/** `tc kit on <name>` opens that kit's review; it never turns the kit on. */
export interface KitReviewRequest {
  name: string
}

/** A kit verb waits this long for the panel (docs/kits.md: "no answer in 2 s"). */
export const KIT_VERB_TIMEOUT_MS = 2000

/** The words a verb gets when the panel does not answer in time. */
export const KIT_NO_ANSWER = 'no answer in 2 s'

/** Replies are cut to this many characters (docs/kits.md). */
export const KIT_REPLY_MAX = 300
