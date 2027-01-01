import type { EventRow, TimelineRead } from '@shared/run-ledger'

/**
 * M1215. WHAT AN AGENT DID IN ITS OWN BROWSER, from the rows main writes while
 * it happens (`actRow`, M1201). Words of main's, never the agent's; the names
 * and addresses in them come from a web page, so they are text and no link.
 *
 * Pure. `scripts/verify-one-replay-browse.cjs`.
 */
export interface Browsed {
  at: number
  /** `Clicked "Save"`. */
  what: string
  /** The page it was on. */
  url?: string
  /** It was refused or stopped, and why. */
  refused?: string
  /** The picture main took right after, as a path. The file may be gone by now: only the newest are kept. */
  picture?: string
}

/** Every browser of an agent is one run of the record, so asking for it leaves room for nothing else. */
export const browserRun = (panelId: string): string => `browser:${panelId}`
/** As many as the record gives at once. */
export const BROWSED_MAX = 200

const ADDRESS = /^[a-z][a-z0-9+.-]*:\S*$/i
const NO_PAGE = /^about:/i

/** The rows of one agent for one piece of work, oldest first. What it did for another piece is that piece's. */
export function browsedOf(read: TimelineRead, panelId: string, itemId: string): Browsed[] {
  const mine = read.entries.flatMap((e) => (e.kind === 'event' && e.row.event === 'tool' && e.row.panelId === panelId && e.row.key?.startsWith('browser:') === true && (e.row.itemId === undefined || e.row.itemId === itemId) ? [e.row] : []))
  return mine.reverse().map(one)
}

/** The record had more than it gave, and what it gave does not go back to where the work began. */
export function cutShort(read: TimelineRead, began: number): boolean {
  const oldest = read.entries.at(-1)
  return !read.reachedStart && oldest !== undefined && oldest.kind !== 'command' && oldest.row.at > began
}

/** The address is on the first line, and a refusal's reason on those after it. A browser that had no page yet has only the reason. */
function one(row: EventRow): Browsed {
  const said = row.detail ?? '', [top = '', ...rest] = said.split('\n')
  const url = ADDRESS.test(top) ? top : undefined, refused = (url === undefined ? said : rest.join('\n')).trim()
  const picture = row.paths?.[0]
  return { at: row.at, what: row.title, ...(url === undefined || NO_PAGE.test(url) ? {} : { url }), ...(refused === '' ? {} : { refused }), ...(picture === undefined ? {} : { picture }) }
}

const SHELLED = /^\s*(?:\S*\/)?tc\s+browser\s+([a-z]+)\b[^\n;&|`$<>]*$/
/** What one tool call asked of the browser, or null when it asked nothing of it. A line that does more than that is a command. */
export function askedOf(name: string, input: Record<string, unknown>, command: string | null): string | null {
  if (command !== null) return SHELLED.exec(command)?.[1] ?? null
  return /^mcp__.*__browser$/.test(name) && typeof input.do === 'string' ? input.do : null
}

/** What main writes after "Tried to", as a whole sentence. */
const TRIED: Readonly<Record<string, string>> = { open: 'open a page', back: 'go back', click: 'click something', type: 'type something', press: 'press a key', upload: 'give it a file', picture: 'take a picture' }
/** `Ada clicked "Save"`, and for one that did not happen, that it did not. */
export function browsedWords(b: Pick<Browsed, 'what' | 'refused'>): string {
  const did = `${b.what.slice(0, 1).toLowerCase()}${b.what.slice(1)}`
  return b.refused === undefined ? did : `${did.replace(/^tried to (\w+)$/, (all, verb: string) => (TRIED[verb] === undefined ? all : `tried to ${TRIED[verb]}`))}, and could not`
}
