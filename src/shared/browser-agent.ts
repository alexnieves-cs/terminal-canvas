/**
 * M1200. THE RULES OF AN AGENT'S OWN BROWSER, with nothing running.
 *
 * An agent asks for a page in words; main decides. These are the decisions that need no browser: which address is
 * allowed, what a field or a button is, how a page is written out for an agent, and what a person is asked. The engine
 * (`src/main/browser-engine.ts`) keeps them. Nothing here trusts a page: every fact about one is a claim it made.
 */

import { browserRefusal, isReadableUrl } from './browser-panel'

/** What an agent may ask its browser for. `ref` is a name from the last read, such as `e7`. */
export type BrowserCommand =
  | { do: 'open'; url: string }
  | { do: 'read' }
  /** `ok` answers OK to a question box this click brings up; without it the answer is Cancel. */
  | { do: 'click'; ref: string; ok?: boolean }
  | { do: 'type'; ref: string; text: string; add?: boolean; enter?: boolean }
  | { do: 'press'; key: string; ok?: boolean }
  | { do: 'scroll'; to: string }
  | { do: 'wait'; text?: string; gone?: string; ms?: number }
  | { do: 'picture' }
  | { do: 'back' }
  | { do: 'upload'; ref: string; path: string }
  | { do: 'status' }
  | { do: 'close' }

export type BrowserAnswer =
  | { ok: true; text: string; url: string; title: string; picture?: string }
  /** `waiting`: the person has been asked and has not answered. The same command again waits for the same question. */
  | { ok: false; why: string; waiting?: true }

/** A socket a room's own process listens on, as one exact address. Never a wildcard: `browser-servers.ts` resolves it. */
export interface OwnServer { address: string; port: number }

export interface BrowserLimits {
  servers: readonly OwnServer[]
  /** Origins the person allowed for this room, as `siteOf` spells them. */
  sites: readonly string[]
}

export type SiteVerdict =
  /** `dial` is the exact socket to connect to. Absent: a name to look up, which must not lead back to this machine. */
  | { kind: 'ok'; site: string; dial?: { host: string; port: number } }
  | { kind: 'ask'; site: string }
  | { kind: 'never'; why: string }

/** `scheme://host:port` with the default port left out, or null. A web socket belongs to the page's own scheme. */
export function siteOf(url: string): string | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  const scheme = u.protocol === 'ws:' ? 'http:' : u.protocol === 'wss:' ? 'https:' : u.protocol
  if ((scheme !== 'http:' && scheme !== 'https:') || u.hostname === '') return null
  const host = u.hostname.replace(/\.$/, '')
  if (host === '') return null
  const usual = scheme === 'http:' ? '80' : '443'
  return `${scheme}//${host}${u.port === '' || u.port === usual ? '' : `:${u.port}`}`
}

const bare = (host: string): string => host.replace(/^\[|\]$/g, '').toLowerCase()

/** This machine, by any of its names. The URL parser has already turned `127.1` and `2130706433` into `127.0.0.1`. */
export function isLoopbackHost(host: string): boolean {
  const h = bare(host)
  return h === 'localhost' || h.endsWith('.localhost') || /^127\.\d+\.\d+\.\d+$/.test(h) || h === '::1' ||
    // Every way of writing "any address of this machine" ends up at it.
    h === '0.0.0.0' || h === '::' || /^::ffff:7f[0-9a-f]{2}:/.test(h) || h === '::ffff:0:0'
}

const portOf = (u: URL): number => u.port !== '' ? Number(u.port) : u.protocol === 'https:' ? 443 : 80

/**
 * May this address be asked for? A room's own server matches by exact address and port. `localhost` is not an address:
 * it is answered by the room's own socket, never by whatever else listens on the other loopback.
 */
export function judgeSite(url: string, limits: BrowserLimits): SiteVerdict {
  const site = siteOf(url)
  if (site === null) return { kind: 'never', why: isReadableUrl(url) ? 'that address names no site' : browserRefusal(url) }
  const u = new URL(site)
  const port = portOf(u)
  const host = bare(u.hostname)
  if (isLoopbackHost(host)) {
    const byName = host === 'localhost' || host.endsWith('.localhost')
    const own = limits.servers.filter((s) => s.port === port && (byName ? s.address === '127.0.0.1' || s.address === '::1' : s.address === host))
    const pick = own.find((s) => s.address === '127.0.0.1') ?? own[0]
    if (pick !== undefined) return { kind: 'ok', site, dial: { host: pick.address, port } }
  }
  if (limits.sites.includes(site)) {
    // The person allowed this very address, so an address on this machine or this network is what they meant.
    const literal = isLoopbackHost(host) || host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host)
    return literal ? { kind: 'ok', site, dial: { host: host.endsWith('.localhost') ? 'localhost' : host, port } } : { kind: 'ok', site }
  }
  return { kind: 'ask', site }
}

/** What an element says it is. Read in a world of its own, so a page's scripts cannot answer for it. */
export interface ElementFacts {
  tag: string
  type: string
  autocomplete: string
  /** `name` and `id` attributes, joined. */
  names: string
  label: string
  placeholder: string
  /** Drawn as dots whatever its type says. */
  masked: boolean
  editable: boolean
  disabled: boolean
  href: string
  /** Its form holds a card field. */
  formCard: boolean
  /** What the button that would send its form says; empty when it has none. */
  formSend: string
  /** What stands around it, so a person can tell one "Buy now" from the next. */
  near?: string
  after?: string
  /** The same for the button that would send its form: Enter in a field presses that one. */
  sendNear?: string
  sendAfter?: string
}

const PASSWORD_WORDS = /pass[\s_-]?(?:word|code|phrase)|\bpwd\b|passwd|\bpin\b(?! (?:(?:a|an|the|this|it|note|board|post|tab)\b|to (?:a|the|my|top|board|profile)\b))|one[\s_-]?time|\botp\b|verification[\s_-]?code|security[\s_-]?code|\b2fa\b|\bmfa\b|\btotp\b|api[\s_-]?key|secret[\s_-]?key|recovery[\s_-]?(?:code|phrase)|\btoken\b(?! (?:limit|count|usage|budget|type|price)\b)|\bsecret\b|private[\s_-]?key|seed[\s_-]?phrase|authenticator|\d[\s_-]?digit[\s_-]?(?:\w+[\s_-])?(?:code|pin|number from)|\b[4-8][\s_-]?digit[\s_-]?number|^digit \d|security (?:answer|question)|\b(?:sms|login|access|auth(?:entication)?|sign[\s_-]?in)[\s_-]?code\b|\bssn\b|social[\s_-]?security/im
const CARD_WORDS = /card[\s_-]?(?:number|no\b|num\b)|cardnumber|\bcvv\b|\bcvc\b|\bcsc\b|\biban\b|account[\s_-]?number|routing[\s_-]?number|sort[\s_-]?code|expir(?:y|ation)[\s_-]?date|\bexpiry\b(?! ?\(?(?:days|hours|minutes|time|policy)\b)|name on (?:the |your )?card|\bmm ?\/ ?yy|^ ?card ?$/im
const PAY_WORDS = new RegExp([
  // "Pay", but not "How to pay" or "Pay stubs"; "payment" only where something is done with it.
  '(?<!\\b(?:how|ways|when) to )\\bpay\\b(?! (?:stubs?|history|methods?|periods?|rates?|grades?|gap)\\b)', '^payment$', '\\b(?:make|submit|send|authori[sz]e|complete|process|confirm)\\b.{0,12}\\bpayment\\b',
  '\\bbuy\\b', '\\bpurchase\\b', '\\bplace (?:your |my |the |this |an |a )?(?:order|bid|bet)\\b', '\\bsubmit (?:your |my |the |this )?order\\b', '\\border now\\b', '\\bbook now\\b',
  '\\bcomplete (?:your |my |the )?(?:order|booking)\\b', '\\bconfirm (?:your |my |and |& |the )*(?:order|booking|payment|transfer|pay)\\b',
  '\\bsubscribe\\b', '\\bdonate\\b', '\\bcheck[ -]?out\\b(?! (?:our|the|this|these|how|what|why|a|an|all|more|branch|commit|date|time|file|repo|code)\\b)',
  '\\bcheck[ -]?out\\b.{0,12}\\b(?:cart|order|items|basket|bag)\\b',
  '\\bstart (?:my |your |free )*trial\\b', '\\bsend money\\b', '\\btransfer (?:funds|money|now)\\b', '^transfer$', '\\badd (?:funds|money|credit)\\b', '\\btop up\\b', '\\bcharge (?:my |the |this )?card\\b',
  '\\brenew\\b(?! (?:session|certificate|token|lease|login|key)\\b)', '\\bupgrade (?:now|(?:my )?plan|to (?:pro|premium|plus|business|team|enterprise|paid|max))\\b', '\\b(?:get|go) (?:pro|premium|plus)\\b'
].join('|'), 'i')
/** A button that names a sum after a word for giving it away. A link that does is mostly an advertisement. */
const PAYS_SUM = /^(?:would you like to |do you want to |are you sure you want to |really )?(?:(?:send|transfer|tip|bid|confirm|authori[sz]e|charge|donate|give|place)(?: \S+){0,3}|add|continue with) ?(?:[$€£¥] ?\d|\d[\d.,]* ?(?:(?:usd|eur|gbp)\b|€|£))/i

/** Splits `cardNumber` and `newPassword2` into words, so a name written for a program reads like a label. */
const words = (s: string): string => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ')

/** One line with ordinary spaces: a line break or a hard space inside "Place order" changes nothing a person sees. */
const plain = (s: string): string => s.replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim()

export type FieldKind = 'password' | 'card' | 'file' | 'plain'

/** What typing here would hand over. A page can hide what a field is for; this reads everything it lets be seen. */
export function fieldKind(f: ElementFacts): FieldKind {
  if (f.tag === 'input' && f.type === 'file') return 'file'
  const auto = f.autocomplete.toLowerCase()
  const said = [f.names, words(f.names), f.label, f.placeholder].map(plain).join('\n')
  if (/\bcc-/.test(auto) || CARD_WORDS.test(said)) return 'card'
  if (f.type === 'password' || f.masked || /password|one-time-code/.test(auto) || PASSWORD_WORDS.test(said)) return 'password'
  return 'plain'
}

export const saysPay = (label: string): boolean => PAY_WORDS.test(plain(label))
/** The words of something that is pressed to do it: a button, or a box that asks for a yes. */
export const paysByWords = (label: string): boolean => saysPay(label) || PAYS_SUM.test(plain(label))

const COINS = '(?:usd|eur|gbp|chf|cad|aud|jpy|pln|czk|huf|inr|cny|brl|mxn|zar|krw|nzd|sgd|hkd|aed|ils|kr|sek|nok|dkk|dollars?|euros?|pounds?|francs?|yen|yuan|rupees?|btc|eth|zł|bitcoins?|ether|coins?|credits?|cents?)'
const MONEY = new RegExp(`\\p{Sc} ?\\p{N}|\\p{N}[\\p{N}.,]* ?(?:\\p{Sc}|${COINS}(?!\\p{L}))|(?<!\\p{L})${COINS} ?\\p{N}`, 'iu')
/** Does a box a page shows speak of paying? Nobody pressed anything that says so, and "Your card will be charged $9" does. */
export const boxPays = (message: string): boolean => {
  const flat = plain(message.normalize('NFKC'))
  return paysByWords(message) || MONEY.test(flat) || /\b[A-Z]{3} ?\d|\d ?(?!(?:CSV|PDF|PNG|JPG|SVG|XML|ZIP|TXT|MP4|GIF|SQL|CSS|API|URL|TAB|ROW)\b)[A-Z]{3}\b/.test(flat) ||
    (/\p{N}/u.test(flat) && /\b(?:charged?|costs?|prices?|total|amount|fees?|billed|debited|owe)\b/i.test(flat))
}

const NUMBER_WORD = new RegExp(`\\p{Sc}|(?<!\\p{L})(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|millions?|billions?|grand|dozen|lakhs?|crores?|(?<=\\p{N} ?\\(?)(?:[kmbt]|mn|mio|mrd|mld)|bn|tn|every|per|daily|weekly|monthly|yearly|annually|days?|weeks?|months?|years?|${COINS})(?!\\p{L})`, 'giu')
const amounts = (text: string): string[] => {
  const flat = plain(text.normalize('NFKC')).toLowerCase()
  // Letters that hang on a number belong to it: 5k is not 5.
  const numbers = [...flat.matchAll(/\p{N}[\p{N}.,]*\p{L}*/gu)].map((m) => m[0].replace(/,(?=\d{3})/g, '').replace(/[.,]+$/, '').replace(/[.,]00$/, ''))
  return [...numbers, ...(flat.match(NUMBER_WORD) ?? [])]
}
/**
 * After a yes to a payment the page often asks once more. That is the same question only when every number, coin and
 * number word in it was on the person's card: this does not try to read a sum, because a page can spell one in any way.
 */
export const asksForMore = (message: string, shown: string): boolean => {
  const seen = new Set(amounts(shown))
  return amounts(message).some((a) => !seen.has(a))
}

/** The same words with a clock in them: an offer that counts down is one offer. A coin beside it makes it a price. */
export const steady = (words: string): string => words.replace(/(?<!\p{Sc} ?)\b\d{1,3}(?::\d{2}){1,2}\b(?! ?\p{Sc})/gu, '0:00')

/** Would pressing this pay for something, as far as the page lets it be known? */
export function wouldPay(f: ElementFacts): boolean {
  const button = f.tag === 'button' || (f.tag === 'input' && /^(?:submit|image|button)$/.test(f.type)) || f.tag === 'a' || f.tag === 'summary' || !f.editable
  if (!button) return false
  if (f.tag === 'a' ? saysPay(f.label) : paysByWords(f.label)) return true
  const sends = (f.tag === 'button' && f.type !== 'button' && f.type !== 'reset') || (f.tag === 'input' && /^(?:submit|image)$/.test(f.type))
  return sends && f.formCard
}

/** Enter in a field sends its form, which is the same as pressing the form's button. */
export const enterWouldPay = (f: ElementFacts): boolean => f.formCard || paysByWords(f.formSend) || (!f.editable && wouldPay(f))

/** What a person is asked. Main writes every word but the ones in quotes, and those are the page's. */
export type BrowserQuestion =
  | { kind: 'site'; site: string; from: string }
  | { kind: 'download'; name: string; from: string; bytes: number }
  | { kind: 'upload'; name: string; path: string; bytes: number; to: string }
  | { kind: 'password'; field: string; letters: number; on: string }
  | { kind: 'pay'; button: string; on: string; near?: string; after?: string }

/** A page's words inside a sentence of ours: one line, short, and in quotes it cannot close. */
export function quoted(text: string, most = 80): string {
  // eslint-disable-next-line no-control-regex
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/["\u201c\u201d]/g, "'")
  return `"${flat.length > most ? `${flat.slice(0, most - 1)}…` : flat}"`
}

const size = (bytes: number): string => bytes <= 0 ? 'size not given' : bytes < 1024 ? `${bytes} bytes` : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`

/** The end of what stands before a button is the part next to it. */
const before = (words = ''): string => quoted(words.length > 80 ? `…${words.slice(-79)}` : words)
/** The page's words a person saw before saying yes to a payment, and nothing else from the card. */
export const paymentShown = (q: BrowserQuestion): string => q.kind === 'pay' ? [quoted(q.button), before(q.near), quoted(q.after ?? '')].join(' ') : ''

export function questionText(q: BrowserQuestion): string {
  switch (q.kind) {
    case 'site': return `Let this room's browsers open ${q.site}? ${isLoopbackHost(new URL(q.site).hostname) ? 'It is on this computer, and this room did not start it.' : 'It is not on this room\'s list.'}`
    case 'download': return `Save a file from ${q.from}? It is called ${quoted(q.name)} (${size(q.bytes)}).`
    case 'upload': return `Give ${q.to} the file ${quoted(q.path, 400)} (${size(q.bytes)})?`
    case 'password': return `Type ${q.letters} letters into ${quoted(q.field)} on ${q.on}? It looks like a password, a code or a card number.`
    case 'pay': return `Press ${quoted(q.button)} on ${q.on}? It looks like a payment.${(q.near ?? '') === '' ? '' : ` The page's words before it: ${before(q.near)}.`}${(q.after ?? '') === '' ? '' : ` The words after it: ${quoted(q.after ?? '')}.`}`
  }
}

/** The one line that says what was asked for, for the agent. */
export function questionShort(q: BrowserQuestion): string {
  switch (q.kind) {
    case 'site': return `open ${q.site}`
    case 'download': return `save ${quoted(q.name)}`
    case 'upload': return `give ${q.to} the file ${quoted(q.name)}`
    case 'password': return `type into ${quoted(q.field)}`
    case 'pay': return `press ${quoted(q.button)}`
  }
}

/** One node of a page's accessibility tree, as `Accessibility.getFullAXTree` gives it. */
export interface AxNode {
  nodeId: string
  ignored?: boolean
  role?: { value?: unknown }
  name?: { value?: unknown }
  value?: { value?: unknown }
  properties?: readonly { name: string; value?: { value?: unknown } }[]
  parentId?: string
  childIds?: readonly string[]
  backendDOMNodeId?: number
}

const ACTS = new Set(['button', 'link', 'textbox', 'searchbox', 'checkbox', 'radio', 'combobox', 'listbox', 'option', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'switch', 'slider', 'spinbutton', 'treeitem', 'DisclosureTriangle', 'Date', 'DateTime', 'InputTime', 'ColorWell', 'PopUpButton'])
const QUIET = new Set(['generic', 'none', 'presentation', 'InlineTextBox', 'LineBreak', 'RootWebArea', 'StaticText', 'LayoutTableCell', 'LayoutTable', 'LayoutTableRow'])
const STATES = ['checked', 'pressed', 'expanded', 'selected', 'disabled', 'required', 'focused'] as const

const str = (v: { value?: unknown } | undefined): string => typeof v?.value === 'string' ? v.value : typeof v?.value === 'number' ? String(v.value) : ''

export interface WriteOut {
  /** The name to give an element, stable while the page stays. */
  refOf: (backendId: number, role: string, name: string) => string
  /** Fields whose value is never written, whatever type they are now. */
  hide: (backendId: number) => boolean
  /** A page's words with secrets taken out, asked before long ones are cut: half a secret is not recognised. */
  clean?: (words: string) => string
  /** What a frame holds, by the frame element's id: null when this browser cannot read it. */
  frame: (backendId: number) => readonly AxNode[] | null
}

/** A field's own words are what somebody typed, not what the page says: its value is written beside it, or hidden. */
const FIELDS = new Set(['textbox', 'searchbox'])

/** What the page says, for waiting on: nothing that stands in a field, or anywhere under something hidden. */
export function pageWords(nodes: readonly AxNode[], hide: (backendId: number) => boolean = () => false): string {
  const byId = new Map(nodes.map((n) => [n.nodeId, n]))
  const field = (role: string): boolean => FIELDS.has(role) || role === 'combobox' || role === 'spinbutton'
  const under = new Map<string, boolean>()
  const quiet = (id: string | undefined): boolean => {
    const path: string[] = []
    let answer = false
    for (let at = id; at !== undefined; at = byId.get(at)?.parentId) {
      const known = under.get(at)
      if (known !== undefined) { answer = known; break }
      const n = byId.get(at)
      if (n === undefined) break
      path.push(at)
      if (field(str(n.role)) || (n.backendDOMNodeId !== undefined && hide(n.backendDOMNodeId))) { answer = true; break }
    }
    for (const p of path) under.set(p, answer)
    return answer
  }
  return nodes.filter((n) => n.ignored !== true && str(n.role) !== 'InlineTextBox' && !quiet(n.parentId)).map((n) => str(n.name)).join('\n')
}

/** In JSON quotes, on one line for every reader: some take U+2028 for the end of a line. */
const inQuotes = (s: string): string => JSON.stringify(s).replace(/[\u0085\u2028-\u202e\u2066-\u2069]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

/**
 * A page as lines an agent can read and point at. Every word of the page's is inside JSON quotes, so text on a page
 * cannot spell a `[e7]` or a line of its own.
 */
export function writeOut(nodes: readonly AxNode[], how: WriteOut, depth = 0, deep = 0): string[] {
  const byId = new Map(nodes.map((n) => [n.nodeId, n]))
  const root = nodes.find((n) => n.parentId === undefined || !byId.has(n.parentId))
  if (root === undefined || deep > 5) return []
  const out: string[] = []
  const cut = (words: string): string => words.length <= 400 ? words : (how.clean?.(words) ?? words).slice(0, 400)
  // A stack, not recursion: a page may nest ten thousand boxes.
  const todo: { id: string; pad: number; above: string }[] = [{ id: root.nodeId, pad: depth, above: '' }]
  const seen = new Set<string>()
  while (todo.length > 0) {
    const next = todo.pop()!
    const n = byId.get(next.id)
    if (n === undefined || seen.has(next.id)) continue
    seen.add(next.id)
    const role = str(n.role)
    const name = str(n.name).replace(/\s+/g, ' ').trim()
    const pad = '  '.repeat(Math.min(next.pad, 12))
    let below = next.pad
    let above = next.above
    const id = n.backendDOMNodeId
    if (n.ignored !== true) {
      if (role === 'StaticText') {
        if (name !== '' && !next.above.includes(name)) out.push(`${pad}${inQuotes(name)}`)
      } else if (role === 'Iframe') {
        const inner = id === undefined ? null : how.frame(id)
        out.push(`${pad}- frame${name === '' ? '' : ` ${inQuotes(name)}`}${inner === null ? ' (not readable here)' : ''}`)
        if (inner !== null) for (const l of writeOut(inner, how, next.pad + 1, deep + 1)) out.push(l)
      } else {
        const focusable = n.properties?.some((p) => p.name === 'focusable' && p.value?.value === true) === true
        const acts = ACTS.has(role) || (focusable && role !== 'RootWebArea')
        if (acts || (!QUIET.has(role) && (name !== '' || role === 'list' || role === 'table' || role === 'form' || role === 'dialog'))) {
          const states = STATES.flatMap((s) => {
            const v = n.properties?.find((p) => p.name === s)?.value?.value
            return v === undefined || v === false || v === 'false' ? [] : [v === true || v === 'true' ? s : `${s}: ${String(v)}`]
          })
          const value = str(n.value)
          const shown = value === '' || value === name ? '' : id !== undefined && how.hide(id) ? ' = (hidden)' : ` = ${inQuotes(cut(value))}`
          out.push(`${pad}- ${role}${name === '' ? '' : ` ${inQuotes(cut(name))}`}${shown}${states.length === 0 ? '' : ` (${states.join(', ')})`}${acts && id !== undefined ? ` [${how.refOf(id, role, name)}]` : ''}`)
          below += 1
          above = name
        }
      }
    }
    const kids = FIELDS.has(role) || (id !== undefined && how.hide(id)) ? [] : n.childIds ?? []
    for (let i = kids.length - 1; i >= 0; i--) todo.push({ id: kids[i], pad: below, above })
  }
  return out
}

/** Keys `press` takes, with what Chromium needs to hear. No letters: words go through `type`, which looks at the field first. */
export const BROWSER_KEYS: Readonly<Record<string, { key: string; code: string; keyCode: number; text?: string; shift?: true }>> = {
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  'Shift+Tab': { key: 'Tab', code: 'Tab', keyCode: 9, shift: true },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  Delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  PageUp: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  PageDown: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
  Home: { key: 'Home', code: 'Home', keyCode: 36 },
  End: { key: 'End', code: 'End', keyCode: 35 }
}

/** One thing a browser did, for the record. */
export interface BrowserAct {
  panelId: string
  roomId: string
  at: number
  /** `Clicked "Save"`: words main wrote, with anything typed already scrubbed. */
  what: string
  url: string
  /** A picture taken after it, as a path. */
  picture?: string
  /** It was refused or stopped, and why. */
  refused?: string
}
