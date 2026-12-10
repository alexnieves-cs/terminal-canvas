/* M834 (FR5). The "what's new" card: once after an update, never on a first
   install, from the release notes the app ships with.

   Pure, so verify:whats-new decides every case under plain node. The card
   (renderer/shell/WhatsNewCard.tsx) is the only reader.

   WHY A KEY OF ITS OWN. The splash's `tc.splash.lastVersion` looks like the
   answer and is not: it is written only when a splash STARTS, so a person who
   turned the startup animation off, or runs with reduced motion, never has
   one, and reading it as "the version they last ran" would call every launch
   of theirs a first install. So the card keeps `tc.whatsNew.seen`, written on
   every launch that decides, shown or not. The splash key and the first-run
   card's `tc.onboarding.done` are read only as EVIDENCE of an earlier install,
   for the one launch that has no `seen` yet: the first launch of the version
   that ships this card. */

/** localStorage: the version whose notes were decided on, shown or not. */
export const WHATS_NEW_KEY = 'tc.whatsNew.seen'

export interface WhatsNewInput {
  /** `tc.whatsNew.seen`; null when this install never decided. */
  seen: string | null
  /** The splash's last version (`tc.splash.lastVersion`), read before this launch wrote it. */
  splashLast: string | null
  /** The first-run card was finished on an earlier launch (`tc.onboarding.done`). */
  onboardingDone: boolean
  /** main's `app.getVersion()`; empty when the preload could not say. */
  version: string
  /** `?tc-splash=off`: every harness, so no suite gains a card it did not ask for. */
  harnessOff: boolean
}

export interface WhatsNewDecision {
  show: boolean
  /** The value to store under WHATS_NEW_KEY, or null to leave storage alone. */
  write: string | null
}

/**
 * Shown once per version, and never on a first install.
 *
 * - The harness and an unknown version change nothing, not even storage: an
 *   empty version written down would make the next real launch look new.
 * - The same version again: nothing to say.
 * - An older `seen`: an update. Show, and write, so it is shown once (a newer
 *   `seen` is a downgrade: written, not shown); the write
 *   happens when the card is DECIDED, like the splash's, so a crash while it is
 *   up cannot bring it back on every launch.
 * - No `seen`: a first install, unless something an earlier install leaves
 *   behind is there (the update that brings this card). Either way the version
 *   is written, so the next update is told apart from a first install.
 */
export function whatsNewDecision(i: WhatsNewInput): WhatsNewDecision {
  if (i.harnessOff || i.version === '') return { show: false, write: null }
  if (i.seen === i.version) return { show: false, write: null }
  // A downgrade (going back to an older build after a bad update) is not
  // news: that version's notes describe what the person just left behind.
  // Written, so the next real update is measured from where they are now.
  if (i.seen !== null) return { show: newer(i.version, i.seen), write: i.version }
  const earlier = (i.splashLast !== null && i.splashLast !== i.version) || i.onboardingDone
  return { show: earlier, write: i.version }
}

/** `a` is a later release than `b`. A version that does not parse counts as later, so an odd build string still gets its card. */
export function newer(a: string, b: string): boolean {
  const parse = (v: string): number[] | null => { const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v.trim()); return m === null ? null : [Number(m[1]), Number(m[2]), Number(m[3])] }
  const x = parse(a)
  const y = parse(b)
  if (x === null || y === null) return true
  for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k]! > y[k]!
  return false
}

export interface WhatsNewCard {
  version: string
  /** The notes' opening paragraph: what the release is, in a sentence or two. */
  summary: string
  /** The first section's heading ("New", "Fixes"), if it has one. */
  heading: string | null
  /** Up to MAX_ITEMS lines from that section, each its bold lead or first sentence, as plain text. */
  items: string[]
  /** Lines in that section beyond the ones shown. */
  more: number
}

export const MAX_ITEMS = 4

/**
 * Markdown to the plain text a card shows. The notes are written for the
 * changelog page, so they carry links, bold leads and `(M834, #201)` refs that
 * mean something there and nothing on a card: links keep their words, the
 * emphasis goes, and a trailing milestone or PR ref is dropped.
 */
export function plainLine(md: string): string {
  // Code spans first, and kept whole: a span can hold `[` or `*`, and a link
  // or emphasis rule run across it eats the text between two spans (6.4.0's
  // "`]` and `[`" did exactly that).
  const out = md.split(/(`[^`]*`)/).map((part) => /^`[^`]*`$/.test(part)
    ? part.slice(1, -1)
    : part
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1$2')).join('')
  return out
    .replace(/\s*\((?:M\d+[^()]*|#\d+[^()]*)\)(?=\s*\.?\s*$)/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * One line of the card from one bullet of the notes. A bullet whose bold
 * lead is a whole sentence says itself in the lead ("**Lenses.** One World,
 * five ways...") and the rest is for the changelog page; otherwise the first
 * sentence of the whole bullet, because a lead that is only the start of a
 * sentence ("**Step 4 of the setup card** no longer shows...") says nothing
 * alone. A card holds a few lines read in passing, not the notes again.
 */
export function itemLine(md: string): string {
  const lead = /^\*\*(.+?[.!?])\*\*/.exec(md.trim())
  if (lead !== null) return plainLine(lead[1]!)
  const t = plainLine(md)
  const end = t.search(/[.!?](\s|$)/)
  return end < 0 ? t : t.slice(0, end + 1)
}

/**
 * The card for one version's notes file, or null when the notes are not there
 * or say nothing. A null is not shown: an update with no notes gets no card
 * rather than an empty one, and the version is still written as seen.
 */
export function whatsNewCard(version: string, notes: string | undefined): WhatsNewCard | null {
  if (notes === undefined) return null
  const lines = notes.replace(/\r\n/g, '\n').split('\n')
  let i = 0
  while (i < lines.length && !/^#\s/.test(lines[i]!)) i++
  i++
  const para: string[] = []
  while (i < lines.length && !/^##\s/.test(lines[i]!)) {
    const t = lines[i]!.trim()
    if (t === '' && para.length > 0) break
    if (t !== '') para.push(t)
    i++
  }
  while (i < lines.length && !/^##\s/.test(lines[i]!)) i++
  const heading = i < lines.length ? plainLine(lines[i]!.replace(/^##\s+/, '')) : null
  i++
  const items: string[] = []
  let current: string[] | null = null
  for (; i < lines.length && !/^##\s/.test(lines[i]!); i++) {
    const line = lines[i]!
    if (/^\s*[-*]\s+/.test(line)) {
      if (current !== null) items.push(itemLine(current.join(' ')))
      current = [line.replace(/^\s*[-*]\s+/, '')]
    } else if (current !== null && line.trim() !== '') {
      current.push(line.trim())
    } else if (current !== null) {
      items.push(itemLine(current.join(' ')))
      current = null
    }
  }
  if (current !== null) items.push(itemLine(current.join(' ')))
  const summary = plainLine(para.join(' '))
  if (summary === '' && items.length === 0) return null
  return { version, summary, heading, items: items.slice(0, MAX_ITEMS), more: Math.max(0, items.length - MAX_ITEMS) }
}
