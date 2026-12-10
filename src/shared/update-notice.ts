import type { UpdateResult } from './ipc-contract'

/**
 * M883 (IN3). AN UPDATE IN TWO CLICKS: the words and the choice of download,
 * pure, so main's check and the renderer's notice say the same thing and a
 * plain-node suite can drive every arm.
 *
 * Still a NOTICE, not an updater (M123: an unsigned build cannot swap itself).
 * What changed is that the notice now carries what a person needs to act in
 * one press: the release's first few notes, the DMG built for THIS Mac's chip
 * (main knows `process.arch`; the renderer never guesses it from a user agent)
 * and the Homebrew line for people who installed with brew. A release with no
 * DMG for the chip falls back to its page, never to the other chip's build.
 */

export type Chip = 'arm64' | 'x64'
export const CHIP_WORDS: Record<Chip, string> = { arm64: 'Apple silicon', x64: 'Intel' }

/** The line `docs/guide/install.md` gives for a Homebrew install; the cask is `terminal-canvas`. */
export const BREW_UPGRADE = 'brew upgrade --cask terminal-canvas'

/** The setup card's one question about updates (the setting is `update.checkOnLaunch`). */
export const UPDATE_ASK = {
  label: 'Check for a new version when the app opens',
  hint: 'It asks the GitHub releases list and sends nothing else.'
} as const

export interface UpdateDownload { url: string; chip: Chip }

/** `process.arch` → the cask's arch word, or null for a chip no DMG is built for. */
export function chipOf(arch: string | undefined): Chip | null {
  return arch === 'arm64' ? 'arm64' : arch === 'x64' ? 'x64' : null
}

/**
 * The DMG for this chip among a release's assets, by the name release.yml
 * and the cask both use (`Terminal-Canvas-<version>-<arch>.dmg`). Only a
 * github.com url is taken: the notice opens it through main's link door, and
 * a feed row pointing anywhere else is not followed.
 */
export function dmgFor(assets: ReadonlyArray<{ name?: unknown; browser_download_url?: unknown }>, arch: string | undefined): UpdateDownload | undefined {
  const chip = chipOf(arch)
  if (chip === null) return undefined
  for (const a of assets) {
    if (typeof a.name !== 'string' || typeof a.browser_download_url !== 'string') continue
    if (!a.name.endsWith(`-${chip}.dmg`)) continue
    if (!a.browser_download_url.startsWith('https://github.com/')) continue
    return { url: a.browser_download_url, chip }
  }
  return undefined
}

/**
 * The release's first notes as plain lines: list items only, markdown links
 * reduced to their words, emphasis marks dropped, each line capped. The body
 * is text from the feed and is shown as text, never rendered as markup.
 */
export function releaseNotes(body: unknown, max = 3): string[] {
  if (typeof body !== 'string') return []
  const out: string[] = []
  for (const raw of body.split(/\r?\n/)) {
    const m = /^\s*[-*]\s+(.*)$/.exec(raw)
    if (m === null) continue
    const line = m[1]!
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*|__/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (line === '') continue
    out.push(line.length > 120 ? `${line.slice(0, 119).trimEnd()}…` : line)
    if (out.length >= max) break
  }
  return out
}

export interface Notice {
  version: string
  title: string
  notes: string[]
  /** The one action: this Mac's DMG, or the release page when there is none. */
  action: { label: string; url: string }
  brew: string
}

/** The notice to show, or null: only a `newer` answer that was not set aside for that version. */
export function noticeFor(result: UpdateResult | null, dismissed: string | null): Notice | null {
  if (result === null || result.kind !== 'newer') return null
  if (dismissed !== null && dismissed === result.version) return null
  const action = result.download !== undefined
    ? { label: `Download for ${CHIP_WORDS[result.download.chip]}`, url: result.download.url }
    : { label: 'Open the release page', url: result.url }
  return { version: result.version, title: `Terminal Canvas ${result.version} is out`, notes: result.notes ?? [], action, brew: BREW_UPGRADE }
}
