import { redactSecrets } from '../redact'

/**
 * M1030. Every sentence a room keeps goes through here: what it remembers,
 * why the lead moved somebody, what a breaker found. Agents write most of
 * them, agents print secrets, and a room is saved and later shown on a page
 * other people may see. Scrubbed BEFORE the cut, so a cut cannot leave half a
 * key that no pattern matches, and again until nothing moves, because a cut
 * can also END a run of letters just where a pattern looks for an end. So a
 * sentence reads back from disk exactly as it was kept.
 */
export function roomText(text: string, max: number): string {
  let now = text
  for (let i = 0; i < 5; i += 1) {
    const next = redactSecrets(now).text.trim().slice(0, max).trimEnd()
    if (next === now) break
    now = next
  }
  return now
}

/** The same, on one line. */
export function roomLine(text: string, max: number): string {
  return roomText(text.replace(/\s+/g, ' '), max)
}
