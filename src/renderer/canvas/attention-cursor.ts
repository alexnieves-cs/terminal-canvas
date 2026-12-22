/**
 * R-090. Where ⌘J last landed. A module-level value, not React state: nothing
 * draws it, and the jump reads and writes it inside one key press.
 */
let cursor: string | null = null

export function attentionCursor(): string | null {
  return cursor
}

export function setAttentionCursor(id: string | null): void {
  cursor = id
}
