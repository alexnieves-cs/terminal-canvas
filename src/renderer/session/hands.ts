/**
 * M1120. WHOSE HANDS ARE ON A TERMINAL. The pure half: what a held session
 * carries, and how what arrives from the terminal is read. The registry does
 * the rest.
 *
 * While a person holds a terminal, nothing else types into it. What agents and
 * the app would have pasted waits in the registry's outbox and goes in, in
 * order, when the person hands it back.
 */

export interface Held { since: number }

/** After a single key that may have answered a question: longer than anyone takes between two letters of a word. */
export const ANSWERED_AFTER_MS = 1000
/** An agent busy this long since it asked has gone on: it was answered without a key this app could recognise. */
export const WORKING_AFTER_MS = 5000

/** Something to put into a terminal. `send` presses Enter after it. */
export interface Outgoing { text: string; send: boolean }

export type ReleaseAnswer =
  | { kind: 'released'; delivered: number }
  /** Words are on the line, unsent, and `waiting` messages would land beside them. Ask, then release with `anyway`. */
  | { kind: 'unsent'; waiting: number }
  | { kind: 'not-held' }

/**
 * Is this the terminal answering its program, rather than a person? xterm sends
 * both through one event. Dropping an answer (its cursor position, its colours)
 * leaves the program waiting for it, so these always pass.
 */
export function isTerminalReply(data: string): boolean {
  return /^(?:\x1b\[[?>=]?[\d;]*[cn]|\x1b\[\??\d+;\d+R|\x1b\[[IO]|\x1b\[\??[\d;]+\$y|\x1b\[[\d;]+t|\x1b[\]P][\s\S]*(?:\x07|\x1b\\))+$/.test(data)
}

/** The pointer, in a program that asked to hear about it. A person's doing, but nothing typed. */
export function isPointerReport(data: string): boolean {
  return /^(?:\x1b\[<[\d;]+[Mm]|\x1b\[M[\s\S]{3})+$/.test(data)
}

/**
 * How many unsent letters are on the line after `data`, given how many there
 * were. An estimate, since a program edits its own line, and one that would
 * rather ask for nothing than let a message land beside somebody's words: a line
 * brought back from history counts, and Option+Enter is a new line, not a send.
 */
export function unsentAfter(unsent: number, data: string): number {
  if (isTerminalReply(data) || isPointerReport(data)) return unsent
  let count = unsent
  if (/^\x1b(?:\[|O)[AB]$/.test(data) || data === '\x10' || data === '\x0e' || data === '\x12') return Math.max(1, unsent)
  if (data === '\x1b\r' || data === '\x1b\n') return unsent + 1
  // A pasted block keeps its line breaks on the line; its markers and the arrow keys are not letters.
  const block = data.startsWith('\x1b[200~')
  for (const ch of data.replace(/\x1b(?:\[[\d;?]*[ -/]*[@-~]|O.|.)?/g, '')) {
    if (!block && (ch === '\r' || ch === '\x03' || ch === '\x15')) count = 0
    else if (ch === '\x7f' || ch === '\b') count = Math.max(0, count - 1)
    else if (block || ch >= ' ') count += 1
  }
  return count
}
