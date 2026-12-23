import { redactSecrets } from '../redact'

/**
 * M1030. Every sentence a room keeps goes through here: what it remembers,
 * why the lead moved somebody, what a breaker found. Agents write most of
 * them, agents print secrets, and a room is saved and later shown on a page
 * other people may see. Scrubbed BEFORE the cut, so a cut can never leave
 * half a key that no pattern matches.
 */
export function roomText(text: string, max: number): string {
  return redactSecrets(text).text.trim().slice(0, max).trimEnd()
}

/** The same, on one line. */
export function roomLine(text: string, max: number): string {
  return roomText(text.replace(/\s+/g, ' '), max)
}
