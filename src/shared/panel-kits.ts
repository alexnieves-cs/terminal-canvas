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

/** The scheme a kit panel's frame loads from: `tc-kit://<name>/<file>`. */
export const KIT_SCHEME = 'tc-kit'

/** The kit name rule from kit-manifest.ts, repeated as a guard for IPC and socket input. */
export const KIT_NAME = /^[a-z][a-z0-9-]{1,39}$/

export function isKitName(s: unknown): s is string {
  return typeof s === 'string' && KIT_NAME.test(s)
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
