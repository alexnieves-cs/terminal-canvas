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

const NO_PAGE = /^about:/i
/** How main begins what did not go through, and only that. */
const TRIED_TO = /^Tried to (\w+)$/

/** The rows of one agent for one piece of work, oldest first. What it did for another piece is that piece's. */
export function browsedOf(read: TimelineRead, panelId: string, itemId: string): Browsed[] {
  const mine = read.entries.flatMap((e) => (e.kind === 'event' && e.row.event === 'tool' && e.row.panelId === panelId && e.row.key?.startsWith('browser:') === true && (e.row.itemId === undefined || e.row.itemId === itemId) ? [e.row] : []))
  return mine.reverse().map(one)
}

/**
 * Steps of this work may be missing: the record gave its newest and they do not go back to where the work began, or the whole
 * record was cut since then. It is kept to a number of lines for everything the app does, and a cut leaves a gap row.
 */
export const cutShort = (read: TimelineRead, began: number): boolean => {
  const oldest = read.entries.filter((e) => e.kind === 'event').at(-1)
  return read.entries.some((e) => e.kind === 'gap' && e.row.at > began) || (!read.reachedStart && oldest !== undefined && oldest.row.at > began)
}

/** The address is the first line, and a refusal's reason is on those after it. A browser that had no page yet has only the reason. The address may hold spaces: what was secret in it is words now. */
function one(row: EventRow): Browsed {
  const said = (row.detail ?? '').split('\n'), tried = TRIED_TO.test(row.title)
  const url = !tried || (said.length > 1 && /^[a-z][a-z0-9+.-]*:/i.test(said[0] as string)) ? said[0] as string : ''
  const refused = tried ? (url === '' ? said : said.slice(1)).join('\n').trim() || 'No reason was recorded.' : undefined
  const picture = row.paths?.[0]
  return { at: row.at, what: row.title, ...(url === '' || NO_PAGE.test(url) ? {} : { url }), ...(refused === undefined ? {} : { refused }), ...(picture === undefined ? {} : { picture }) }
}

/** What came back to the agent, without what `tc` or the MCP server wraps it in. */
export function toldOf(content: string): string {
  if (content.trimStart().startsWith('{')) {
    try {
      const reply = JSON.parse(content) as { text?: unknown; error?: unknown } | null, is = reply?.text ?? reply?.error
      if (typeof is === 'string') return is
    } catch { /* It is no reply of ours, so it is told as it stands. */ }
  }
  return content.replace(/^(?:Exit code \d+\n)?tc: /, '')
}
/** Whether an answer is the one to this row. Main answers an ask with the words it writes down, so the words say it and no guess from the order does. */
export function answers(row: Pick<Browsed, 'what' | 'refused'>, asked: string, told: string): boolean {
  const tried = TRIED_TO.exec(row.what)?.[1]
  if (tried !== undefined && tried !== asked) return false
  const words = (row.refused ?? row.what).split('\n')[0]?.trim()
  return words !== undefined && words !== '' && told.split('\n').some((l) => l.trim() === words)
}

/** One line that asks the browser and does nothing else: bare words, and quoted ones that a shell leaves as they are. */
const SHELLED = /^\s*(?:\S*\/)?tc[ \t]+browser[ \t]+([a-z]+)(?:[ \t]+(?:'[^']*'|"(?:[^"$`\\]|\\["\\$`])*"|\\[^\n]|[^\s"'`$;&|<>()\\])+)*(?:[ \t]+2>&1)?\s*$/
/** Codex hands its commands to a shell. */
const WRAPPED = /^(?:\S*\/)?(?:ba|z)?sh -l?c (?:'((?:[^']|'\\'')*)'|"((?:[^"\\]|\\[\s\S])*)"|([^'"][\s\S]*))$/
const bare = (command: string): string => { const m = WRAPPED.exec(command.trim()); return m === null ? command : m[1]?.replaceAll("'\\''", "'") ?? m[2]?.replace(/\\(["\\$`])/g, '$1') ?? m[3] ?? command }
/** What one tool call asked of the browser, or null when it asked nothing of it. A line that does more than that is a command. Another server's tool of that name is another browser. */
export function askedOf(name: string, input: Record<string, unknown>, command: string | null): string | null {
  if (command !== null) return SHELLED.exec(bare(command))?.[1] ?? null
  return /^(?:mcp__)?terminal[-_]canvas(?:__|\.)browser$/.test(name) && typeof input.do === 'string' ? input.do : null
}

/** What main writes after "Tried to", as a whole sentence. */
const TRIED: Readonly<Record<string, string>> = { open: 'open a page', back: 'go back', click: 'click something', type: 'type something', press: 'press a key', upload: 'give it a file', picture: 'take a picture' }
/** `Ada clicked "Save"`. One that was stopped may have happened all the same, as when the page never settled after it, so it is not said that it did not. */
export function browsedWords(b: Pick<Browsed, 'what' | 'refused'>): string {
  const verb = b.refused === undefined ? undefined : TRIED_TO.exec(b.what)?.[1]
  if (verb === undefined) return `${b.what.slice(0, 1).toLowerCase()}${b.what.slice(1)}`
  // It may have run out of time, been stopped, or been refused after the wait was over: the reason is shown with it.
  return verb === 'wait' ? 'waited on the page, and that did not end as it asked' : `tried to ${TRIED[verb] ?? verb}, and was refused or stopped`
}
