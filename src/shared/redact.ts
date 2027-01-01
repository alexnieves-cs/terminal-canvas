/**
 * M39, for M48. Backlog #31's standing rule made concrete: anything that moves
 * terminal bytes OFF the machine is a disclosure surface, because agents print
 * secrets — they `cat` a `.env`, echo a token into a curl, paste an error with
 * a session cookie in it. This is the scrubber that surface applies before a
 * byte leaves. It is deliberately NOT applied to the live terminal (the
 * user's own screen) and not to the local log (marked, not redacted, by the
 * setting's own description); its customers are the text export and the
 * diagnostics bundle.
 *
 * Detection is heuristic and fails toward the user, never toward silence:
 * every match becomes a placeholder that NAMES what it replaced, nothing is
 * dropped, and the count comes back so an export can say how many. The
 * patterns are the well-known shapes with a distinctive prefix or envelope;
 * a bare hex sha, a UUID or the word "token" is never touched, because an
 * export that redacts a commit sha is one nobody can act on.
 *
 * M1312. A key is found by its own shape and not by a word boundary beside it:
 * `TOKEN_ghp_…`, a colour code, or a line break written out as `\n` stands
 * against a key and hid it. Every pattern here is linear, because the text is
 * whatever an agent printed and this runs in the main process: none may begin
 * again inside a run it has already read (`verify-one-redact.cjs` times them).
 *
 * M1400. All of that is `redactSecrets`, for a whole text. For a part of one there is `redactCut`, which cannot always
 * name what it takes, and `redactClip` for a short line from a long text. Cutting first and calling `redactSecrets`
 * after is the mistake they are for.
 *
 * Imports nothing; plain-node checked in verify:usage, verify-one-redact and verify-redact-cut.
 */
export interface Redaction {
  text: string
  count: number
}

/** What begins a terminal code: the byte itself, or how a log, JSON or a shell writes it. */
const BEGINS = String.raw`(?:\x1b|\\x1[bB]|\\u001[bB]|\\033|\\e|\^\[)`
/**
 * For a beginning that also ends ordinary words (`task-`, `risk_test_`, `shelf_`, `pnpm_`, `highp_`, `PasswordBearer`, `keyJson`):
 * no letter before it, unless that letter ends an escape or a terminal code, whole or with its first byte lost.
 * `\a` is not one: it is how `C:\docs\ask-the-team` reads.
 */
const APART = String.raw`(?:(?<![A-Za-z])|(?<=${BEGINS}(?:\[[0-9;:?]{0,60}|[()])?[A-Za-z]|\x9b[0-9;:?]{0,60}[A-Za-z]|\[(?:[0-9;:?]{1,60}[A-Za-z]|m)|\\(?:[befnrtv]|x[0-9A-Fa-f]{2}|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})|%[0-9A-Fa-f]{2}))`

/** The beginning is looked for first and what is before it after: looked at from every letter, it took five times as long. */
const apart = (begins: string, rest: string): RegExp => new RegExp(`${begins}(?<=${APART}${begins})${rest}`, 'g')

const RULES: Array<{ pattern: RegExp; placeholder: string }> = [
  { pattern: apart('Bearer', String.raw`\s+[A-Za-z0-9._~+/=-]{16,}`), placeholder: 'Bearer [redacted bearer token]' },
  { pattern: /AKIA[0-9A-Z]{16}/g, placeholder: '[redacted aws key]' },
  { pattern: apart('gh[pousr]_', '[A-Za-z0-9]{20,}'), placeholder: '[redacted github token]' },
  // Against a letter only when it is made as they are: not `highs_` and a commit, nor `highp_` and a name.
  { pattern: /gh[pousr]_(?=[a-z0-9]*[A-Z])(?=[A-Za-z]*[0-9])[A-Za-z0-9]{36,}/g, placeholder: '[redacted github token]' },
  { pattern: /github_pat_[A-Za-z0-9_]{20,}/g, placeholder: '[redacted github token]' },
  // After an underscore it has to have a digit: `messages_sk-SK-…` is a language.
  { pattern: apart('sk-', '(?:(?<!_sk-)|(?=[A-Za-z_-]{0,80}[0-9]))[A-Za-z0-9_-]{20,}'), placeholder: '[redacted api key]' },
  { pattern: /xox[abpors]-[A-Za-z0-9-]{10,}/g, placeholder: '[redacted slack token]' },
  // The 2026-11-09 audit's additions: shapes an agent prints just as often as
  // the ones above, none of which the `sk-` rule reaches (Stripe's separator is
  // an underscore). Each has a distinctive prefix, so none can touch a sha.
  { pattern: apart('[sr]k_(?:live|test)_', '[A-Za-z0-9]{16,}'), placeholder: '[redacted stripe key]' },
  { pattern: /AIza[A-Za-z0-9_-]{35,}/g, placeholder: '[redacted google api key]' },
  { pattern: /glpat-[A-Za-z0-9_-]{20,}/g, placeholder: '[redacted gitlab token]' },
  { pattern: apart('npm_', '[A-Za-z0-9]{36,}'), placeholder: '[redacted npm token]' },
  { pattern: apart('hf_', '[A-Za-z0-9]{30,}'), placeholder: '[redacted hugging face token]' },
  // A password inside a URL (`https://user:pass@host`, a database DSN). The
  // scheme, the user and the host stay so the line still says where it points;
  // only the password goes. A URL with no userinfo is never touched (redact.3).
  // With no user it is still one (`redis://:pass@host`), but in http it is a port.
  // The placeholder holds NO SPACE, unlike the others: phoneText cuts a word at
  // its last `@`, and a space inside the userinfo would split the word first and
  // leave the user name on the phone (verify:mcp push.1).
  { pattern: /(?<=[a-z0-9+.-]):\/\/([^\s:/@]+|(?<!https?:\/\/)):(?!\[redacted\]@)[^\s/@]+@/gi, placeholder: '://$1:[redacted]@' }
]

/** Put `put` where `from` to `to` was. */
interface Cut { from: number; to: number; put: string }

const PRIVATE = '[redacted private key]'

/** PGP's says BLOCK after it. */
const HEADER = /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/, FOOTER = /-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/

/** A private key, header to footer, whatever is inside it. By hand: as one pattern, a thousand headers with no footer is a thousand readings to the end. */
function envelopes(text: string): Cut[] {
  const cuts: Cut[] = [], begin = new RegExp(HEADER, 'g'), end = new RegExp(FOOTER, 'g')
  for (let b = begin.exec(text); b !== null; b = begin.exec(text)) {
    end.lastIndex = begin.lastIndex
    if (end.exec(text) === null) break
    cuts.push({ from: b.index, to: end.lastIndex, put: PRIVATE })
    begin.lastIndex = end.lastIndex
  }
  return cuts
}

/**
 * By hand too. `keyJsonSchema.properties.description` has the shape of one, so a letter before it is allowed only when
 * the middle part begins `eyJ` as well. The end of a run is found once, and a run that fails for its lengths fails everywhere.
 */
function jwts(text: string): Cut[] {
  const cuts: Cut[] = [], other = /[^\w-]/g, starts = new RegExp(`${APART}eyJ`, 'y')
  const ends = (from: number): number => { other.lastIndex = from; return other.exec(text)?.index ?? text.length }
  let one = -1
  for (let i = text.indexOf('eyJ'); i !== -1; i = text.indexOf('eyJ', i)) {
    if (one < i) one = ends(i)
    starts.lastIndex = i
    if (!text.startsWith('eyJ', one + 1) && !starts.test(text)) { i += 3; continue }
    const two = ends(one + 1), three = ends(two + 1)
    const is = text[one] === '.' && text[two] === '.' && one - i > 10 && two - one > 8 && three - two > 8
    if (is) cuts.push({ from: i, to: three, put: '[redacted jwt]' })
    i = is ? three : one
  }
  return cuts
}

/** The header that says what follows is a sign-in, as curl, JSON, code, YAML and a log write it. */
const HEADS = /authorization\W{0,12}(?:value\W{0,6}|b["'])?$/i
/** `Basic` and, for docker and npm, `auth`, with whatever a program puts between that and the letters. */
const LEADS = /(basic|auth)(?:[\s"'`:=+\\]|%20){1,20}/gi
/** JSON may write a slash as `\/`. No longer than this: a pattern that takes one letter or two at a time runs out of room in millions. */
const TOKEN = String.raw`(?:[A-Za-z0-9+/_-]|\\/){4,65536}={0,2}`
const BREAK = String.raw`(?:\r?\n|(?:\\r)?\\n)[ \t]{0,20}`
/** Not a word, for behind the header, where the password may be in letters nobody can read here. */
const MIXED = /[0-9+/=]|[a-z][A-Z]|[A-Z]{2}/

/** A name and a password in base64 are letters with a colon. "Basic authentication" has the same shape and comes out as noise. */
function signIn(token: string, half: boolean): boolean {
  const letters = token.replace(/\\[rn]|[\\=\s]/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if ((letters.length < (half ? 6 : 8) && !token.endsWith('=')) || !MIXED.test(token)) return false
  try {
    const bytes = Uint8Array.from(atob(letters.slice(0, letters.length - (letters.length % 4 === 1 ? 1 : 0))), (c) => c.charCodeAt(0))
    // `stream` forgives a last letter that is cut in two.
    const plain = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true })
    return /^[^\x00-\x08\x0b-\x1f\x7f-\x9f]+$/.test(plain) && (half || plain.includes(':'))
  } catch { return false }
}

/** What each letter of base64 stands for. */
const SIX = new Int8Array(128).fill(-1)
for (const [i, c] of [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].entries()) SIX[c.charCodeAt(0)] = i
SIX[45] = 62; SIX[95] = 63

/**
 * Where a name and a password in base64 that begin at `from` end, or -1. Read letter by letter and given up at the first
 * that no text has: a log can have a first word on every line, and whatever stands behind each is read for it.
 */
function signInEnd(text: string, from: number): number {
  const on = new RegExp(BREAK, 'y')
  let end = -1, letters = 0, bits = 0, have = 0, more = 0, colon = false
  for (let at = from, line = 0; line <= 12; line++) {
    const begun = at
    let here = 0, good = true
    for (; at < text.length; at++) {
      let c = text.charCodeAt(at)
      if (c === 92 && text.charCodeAt(at + 1) === 47) { at++; c = 47 }
      const six = c < 128 ? SIX[c] as number : -1
      if (six === -1) break
      // Long enough to be sure of: the rest of the word is its. With no colon yet it is none, or every `auth+` in one long
      // word would be read to the end of it.
      if (letters + here++ > 1200) { if (colon) continue; good = false; break }
      bits = ((bits << 6) | six) & 0xfff; have += 6
      if (have < 8) continue
      have -= 8
      const byte = (bits >> have) & 0xff
      if (more > 0) { if (byte >> 6 !== 2) { good = false; break } more-- }
      // `echo name:password | base64` has the line end in it.
      else if ((byte < 32 && byte !== 9 && byte !== 10) || (byte > 126 && byte < 194) || byte > 244) { good = false; break }
      else if (byte === 58) colon = true
      else if (byte > 127) more = byte < 224 ? 1 : byte < 240 ? 2 : 3
    }
    if (!good || here < 2) break
    letters += here
    const pads = text.startsWith('==', at) ? 2 : text[at] === '=' ? 1 : 0
    at += pads
    // In the next line only when nothing else is in that word, and it is not one as short as `OK`.
    if (line > 0 && (/[\w/+=-]/.test(text.charAt(at)) || (pads === 0 && here < 4))) break
    if (colon && (letters >= 8 || pads > 0)) end = at
    // And on from there only under a line as long as a wrapped one is.
    if (pads > 0 || letters > 1200 || (line > 0 && here < 20)) break
    on.lastIndex = at
    if (!on.test(text) || on.lastIndex === begun) break
    at = on.lastIndex
  }
  return end
}

/** M1405. `Authorization: Basic …` is a name and a password that anybody can read. */
function basics(text: string): Cut[] {
  const cuts: Cut[] = [], leads = new RegExp(LEADS), token = new RegExp(TOKEN, 'y'), on = new RegExp(`${BREAK}(${TOKEN})(?![\\w/+=-]|\\.\\w|:\\s)`, 'y')
  for (let m = leads.exec(text); m !== null; m = leads.exec(text)) {
    const from = leads.lastIndex
    let to = signInEnd(text, from)
    if (m[1]!.length === 5 && HEADS.test(text.slice(Math.max(0, m.index - 40), m.index))) {
      // In letters that do not decode here. Known by the header before it, and by not being a word.
      token.lastIndex = from
      // What did decode may be only the first lines of it.
      let last = to === -1 ? token.exec(text)?.[0] : text.slice(from, to).split(/[\r\n \t]|\\n/).pop()
      if (to === -1 && last !== undefined && MIXED.test(last)) to = from + last.length
      while (to !== -1 && last !== undefined && last.length >= 40 && !last.endsWith('=')) {
        on.lastIndex = to
        last = on.exec(text)?.[1]
        if (last !== undefined && MIXED.test(last)) to = on.lastIndex
        else break
      }
    }
    // Refused, the next one may begin in what was just read: `"auth": "Basic …"`.
    if (to === -1) { leads.lastIndex = m.index + m[1]!.length; continue }
    cuts.push({ from, to, put: '[redacted password]' })
    leads.lastIndex = to
  }
  return cuts
}

function found(text: string, rule: (typeof RULES)[number]): Cut[] {
  const cuts: Cut[] = []
  for (const m of text.matchAll(rule.pattern)) {
    // `$1` is the one back-reference a placeholder may carry. M660. Put in by a function: a string replacement
    // would read a `$&` or `$'` inside the user name as a pattern and mangle the line.
    cuts.push({ from: m.index, to: m.index + m[0].length, put: rule.placeholder.replace('$1', () => m[1] ?? '') })
  }
  return cuts
}

/** Terminal codes, each at its place in the text without them. */
type Codes = { at: number; code: string }[]

/** Every rule in turn, envelopes first, so a key inside one is one replacement and not many. A code inside what is replaced is kept, after it. */
function scrub(text: string, codes: Codes): Redaction {
  let count = 0, out = text
  for (const cuts of [envelopes, basics, jwts, ...RULES.map((r) => (t: string) => found(t, r))]) {
    const all = cuts(out)
    if (all.length === 0) continue
    count += all.length
    let next = '', last = 0, c = 0, shift = 0
    for (const { from, to, put } of all) {
      next += out.slice(last, from) + put
      last = to
      for (; c < codes.length && codes[c]!.at <= from; c++) codes[c]!.at += shift
      for (; c < codes.length && codes[c]!.at < to; c++) codes[c]!.at = next.length
      shift = next.length - to
    }
    for (; c < codes.length; c++) codes[c]!.at += shift
    out = next + out.slice(last)
  }
  return { text: out, count }
}

/** Colours, "clear to the end of the line", modes and character sets: what a tool puts inside a word. A code that moves the cursor parts two words, and stays. */
const CODE = /(?:\x1b\[|\x9b)(?:[0-9;:]*[mK]|\?[0-9;]*[hl])|\x1b(?:[()*+][A-Z0-9]|[=>7])/g

export function redactSecrets(text: string): Redaction {
  if (!/[\x1b\x9b]/.test(text)) return scrub(text, [])
  // A search tool colours part of a key, so it is looked for without the colours, and what is not a key gets them back.
  const codes: Codes = []
  let plain = '', last = 0
  for (const m of text.matchAll(CODE)) {
    plain += text.slice(last, m.index)
    codes.push({ at: plain.length, code: m[0] })
    last = m.index + m[0].length
  }
  const first = scrub(plain + text.slice(last), codes)
  const parts: string[] = []
  last = 0
  for (const { at, code } of codes) { parts.push(first.text.slice(last, at), code); last = at }
  parts.push(first.text.slice(last))
  // And once more with them: only the code stood between a word and the key.
  const second = scrub(parts.join(''), [])
  return { text: second.text, count: first.count + second.count }
}

/** Where the run of these characters at the end of `text` begins. By hand: `[…]*$` reads a long text once from every place in it. */
function runAtEnd(text: string, is: RegExp): number {
  let i = text.length
  while (i > 0 && is.test(text[i - 1]!)) i--
  return i
}

/** The first letters of a key, with the rule each has above for what may stand before it, so that `task-runner` is not one. */
const KEY_BEGINS = new RegExp([
  ...['gh[pousr]_', 'sk-', '[sr]k_(?:live|test)_', 'npm_', 'hf_', 'eyJ'].map((begins) => `${begins}(?<=${APART}${begins})`),
  'gh[pousr]_(?=[a-z0-9]*[A-Z])(?=[A-Za-z]*[0-9])', 'github_pat_', 'xox[abpors]-', 'AKIA', 'AIza', 'glpat-'
].join('|'), 'g')

/** M1400. What a cut left of a key at the end: it began, and the rest is not here, so no rule knows it. */
function withoutHalfAtEnd(out: string): string {
  KEY_BEGINS.lastIndex = runAtEnd(out, /[\w.-]/)
  const key = KEY_BEGINS.exec(out)
  if (key !== null) return out.slice(0, key.index)
  const token = runAtEnd(out, /[\w.~+/=-]/), before = runAtEnd(out.slice(0, token), /\s/)
  if (before < token && out.slice(0, before).endsWith('Bearer')) return out.slice(0, token)
  const tail = out.slice(-8000), lead = [...tail.matchAll(LEADS)].at(-1)
  if (lead !== undefined) {
    const from = lead.index + lead[0].length, half = tail.slice(from)
    if (/^[\w+/=\\\s-]+$/.test(half) && ((lead[1]!.length === 5 && !/\s/.test(half) && HEADS.test(tail.slice(Math.max(0, lead.index - 40), lead.index))) || signIn(half, true))) return out.slice(0, out.length - half.length)
  }
  // `://user:pass` with its `@` cut off. A port looks the same and stays when what is before it is a host's name.
  const user = runAtEnd(out, /[^\s/@]/), colon = out.indexOf(':', user)
  if (colon === -1 || out.slice(Math.max(0, user - 3), user) !== '://') return out
  return /^(?:localhost|[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}):\d{1,5}$/.test(out.slice(user, user + 400)) ? out : out.slice(0, colon)
}

/** The same at the start, where nothing says what the end of a key is, so the whole word goes that the cut fell in. */
function withoutHalfAtStart(text: string): string {
  // The end of a password, up to its `@`.
  let out = text.replace(/^:?\/{0,2}[^\s/@]{0,200}@/, '')
  // Of `"auth": "…"` and `Basic …` the word before is cut, and the whole password is here.
  const login = new RegExp(`^\\w{0,5}(?:[\\s"'\`:=+\\\\]|%?20){1,20}(${TOKEN})`).exec(out)
  if (login !== null && signIn(login[1] as string, false)) out = out.slice(login[0].length)
  // `earer <token>`: the word before is all that says it is one. Cut right behind that word, a long word with a digit in it is taken for a token.
  return out.replace(/^(?:e?a?r?er|r)\s+[\w.~+/=-]{16,}|^(?:a?s?ic|c)\s+(?=[\w+/-]{0,200}(?:[0-9=]|[a-z][A-Z]))[\w+/=-]{8,}|^\s+(?=[A-Za-z._~+/=-]{0,200}[0-9])[\w.~+/=-]{16,}|^[\w.~+/=-]+/, '')
}

const WORD = /^(?:[A-Z]?[a-z]{2,}(?:[A-Z][a-z]{2,}){0,5}|[a-z]?[A-Z]{1,4}|[a-zA-Z])[0-9]{0,4}$/
/** A folder path is made of the same letters, but its parts are words. A long key has a few like that by chance, so they must hold most of the letters. */
function isPath(run: string): boolean {
  const words = run.split('/').filter((x) => WORD.test(x))
  return words.length >= 3 && words.join('').length * 3 > run.replace(/\//g, '').length * 2
}
/** A row of a private key's body, or all of it on one line. Upper case, lower case and a digit: a rule of `=====` and a hash are not. */
const isRow = (run: string): boolean => /[a-z]/.test(run) && /[A-Z]/.test(run) && /[0-9]/.test(run) && !isPath(run)
/** What is left of a row, or the last one, which is short. A word is not. */
const isPart = (x: string): boolean => /^[A-Za-z0-9+/]{1,76}={0,2}$|^=[A-Za-z0-9+/]{4}$/.test(x) && /[0-9+/=]|[a-z][A-Z]|[A-Z]{2}[a-z]/.test(x)

/** From the first row in a line to the end of the last, with the short one behind it. A key can stand on one line with spaces in it. */
function rowsIn(line: string): { from: number; to: number } | null {
  let from = -1, to = -1
  // A lock file's hash and a public key are made of the same letters, and say what they are.
  for (const m of line.matchAll(/[A-Za-z0-9+/]{40,}={0,2}/g)) if (!/(?:\bsha(?:1|256|384|512)[-:]|\b(?:ssh|ecdsa|sk)-[\w@.-]{1,40} )$/i.test(line.slice(Math.max(0, m.index - 60), m.index)) && isRow(m[0])) { if (from === -1) from = m.index; to = m.index + m[0].length }
  if (from === -1) return null
  const short = /^\s+([A-Za-z0-9+/]{1,76}={0,2})(?![\w+/=])/.exec(line.slice(to, to + 100))
  if (short !== null && isPart(short[1] as string)) to += short[0].length
  return { from, to }
}

/**
 * A private key that has lost its header, its footer or both. It is known by the rows of its body, wherever in a line
 * they stand: behind a log's name, a time, a diff mark, a quote. The short rows beside them go too. A header or footer
 * with no rows takes nothing with it, because people write about them. What it still gets wrong is
 * listed in `docs/build-log/m1400-cut-keys.md`.
 */
function withoutRows(text: string): string {
  // A key inside JSON or code has its line ends written out. The odd places are what stood between two lines.
  const parts = text.split(/(\r?\n|\r|(?:\\r)?\\n)/), lines: string[] = []
  for (let i = 0; i < parts.length; i += 2) lines.push(parts[i] as string)
  const gone = rowsOf(lines)
  if (gone.size === 0) return text
  let out = ''
  for (let i = 0; i < lines.length; i++) {
    const between = i === 0 ? '' : (parts[i * 2 - 1] as string), g = gone.get(i), line = lines[i] as string
    if (g === undefined) { out += between + line; continue }
    if (!gone.has(i - 1)) out += `${between}${line.slice(0, g.from)}${PRIVATE}`
    // What follows the key on its last line is not the key's.
    if (!gone.has(i + 1)) out += line.slice(g.to)
  }
  return out
}

type Gone = Map<number, { from: number; to: number }>

/** Which part of which lines is a private key's. */
function rowsOf(lines: readonly string[]): Gone {
  const last = lines.length - 1, gone: Gone = new Map()
  const at = (i: number): string => lines[i] ?? ''
  const all = (i: number, from = 0): void => { gone.set(i, { from, to: at(i).length }) }
  const headerIn = (i: number): number => at(i).search(/-----BEGIN [A-Z ]{0,40}PRIVATE KEY/)
  const endsBare = (i: number): boolean => /-----[^\w]*$/.test(at(i).slice(-200))
  const isFooter = (i: number): boolean => /-----END [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----/.test(at(i))
  /** The line without what stood before the row next to it: the same width, or the same kind of thing. */
  const bare = (i: number, width: number): string => {
    // A row is not this long, and a long line of spaces would be read again from each of them.
    if (at(i).length > 400) return ''
    const cut = unjoined(at(i).slice(width)).replace(/["'\\\s│|]+$/, '')
    return isPart(cut) ? cut : unjoined(at(i)).replace(/^[\s"'>|+-]+|["'\\\s]+$/g, '')
  }
  /** Code joins two strings with a plus, which is a letter of a key too. */
  const unjoined = (x: string): string => x.replace(/["'`]\s{0,8}[+,.&]\s{0,8}$/, '')
  /** What a cut left of a row, at the end of a line that may have lost what stood before the row. -1 for none. */
  const tail = (i: number): number => {
    const m = /[A-Za-z0-9+/]{1,76}={0,2}(?=["'`\\\s│|]{0,40}$)/.exec(unjoined(at(i).slice(-120)))
    return m !== null && isPart(m[0]) ? Math.max(0, at(i).length - 120) + m.index : -1
  }
  /** In code a quote and a plus stand between two rows. */
  const isSeam = (i: number): boolean => i >= 0 && i <= last && /^[^\w]{0,8}$/.test(at(i))
  const isNote = (i: number, width: number): boolean => [at(i), at(i).length < width ? at(i) : at(i).slice(width)].some((x) => /^[^\w]*$|^\W{0,8}[A-Za-z][A-Za-z-]{0,30}: /.test(x))
  /** The header over line `i`, whose row starts at `width`, with its notes between, or -1. */
  const headerOver = (i: number, width: number): number => {
    let up = i - 1
    while (up >= 0 && i - up <= 10 && headerIn(up) === -1 && isNote(up, width)) up--
    return up >= 0 && i - up <= 10 && endsBare(up) ? (headerIn(up) === -1 ? -1 : up) : -1
  }
  for (let i = 0; i <= last; i++) {
    const rows = rowsIn(at(i))
    if (rows === null) continue
    const header = headerIn(i), width = rows.from
    gone.set(i, header !== -1 && header < rows.from ? { from: header, to: rows.to } : rows)
    const over = headerOver(i, width)
    if (over !== -1) { all(over, headerIn(over)); for (let k = over + 1; k < i; k++) all(k) }
    // The cut fell in the row before this one.
    else if (i === 1 && !gone.has(0) && tail(0) !== -1) all(0, tail(0))
    const next = isSeam(i + 1) && (at(i + 1) !== '' || i + 2 === last) ? i + 2 : i + 1
    if (next <= last && rowsIn(at(next)) === null && isPart(bare(next, width))) {
      all(next)
      if (next === i + 2) all(i + 1)
      if (/^=/.test(bare(next + 1, width)) && isPart(bare(next + 1, width))) all(next + 1)
    } else if (next === last && tail(last) !== -1) {
      all(last, tail(last))
      if (next === i + 2) all(i + 1)
    }
  }
  // No full row is left: a header and what the end was cut in, or the end of the last row and a footer.
  for (let i = 0; i <= last; i++) {
    if (gone.has(i)) continue
    const cipher = at(i).search(/DEK-Info: [\w-]+,/), width = headerIn(i) === -1 ? cipher : headerIn(i)
    if (width !== -1 && (width === cipher || endsBare(i))) {
      let k = i + 1
      while (k <= last && k - i <= 10 && isNote(k, width)) k++
      const body = k
      while (k <= last && (isSeam(k) || isPart(bare(k, width)))) k++
      if (k > last && body <= last) { all(i, width); for (let j = i + 1; j <= last; j++) all(j) }
    } else if (i === last && /-----BEGIN [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----(?:\s+[A-Za-z-]{1,30}: \S{1,60})*\s*[A-Za-z0-9+/]{1,76}={0,2}$/.test(at(i)) && tail(i) !== -1) {
      // The header, and what the end was cut in, on one line.
      all(i, headerIn(i))
    } else if (isFooter(i) && !gone.has(i - 1)) {
      const foot = at(i).indexOf('-----END')
      let k = i - 1
      while (k > 0 && (isSeam(k) || isPart(bare(k, foot)))) k--
      // The first line lost its own start, so what stood before the row may be gone too.
      if (k === 0 && (isSeam(0) || tail(0) !== -1)) k--
      const over = bare(i - 1, foot)
      if (k < 0 && i > 0) for (let j = 0; j < i; j++) all(j)
      // Right over a footer a part that no word looks like is the last row, whatever stands above it.
      else if (isPart(over) && (over.endsWith('=') || (over.length >= 12 && isRow(over)))) all(i - 1)
      // PGP's last row stands over a checksum.
      else if (/^=[A-Za-z0-9+/]{4}$/.test(over) && /PGP/.test(at(i))) { all(i - 1); if (isPart(bare(i - 2, foot))) all(i - 2) }
    }
  }
  // The footer of what is gone goes with it.
  for (let i = 1; i <= last; i++) if (gone.has(i - 1) && !gone.has(i) && isFooter(i)) {
    const m = /-----END [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----/.exec(at(i)) as RegExpExecArray
    gone.set(i, { from: 0, to: m.index + m[0].length })
  }
  return gone
}

/**
 * M1401. Lines that are drawn one by one, such as a diff's. Each is scrubbed as it is, and only a private key is looked
 * for across them, because no single line says it is one. Every line stays at its own place, and one that held a part of
 * a key says so: a line of a diff must never go empty, or show another's words, with nobody told.
 */
export function redactLines(given: readonly string[]): string[] {
  const lines = given.map((l) => redactSecrets(l.replace(CODE, '')).text), gone = rowsOf(lines)
  // Header to footer, from the last header before it, and only with a row between: code that looks for keys has both in strings.
  let begun = -1, row = false
  for (const [i, line] of lines.entries()) {
    const head = line.search(HEADER), foot = FOOTER.exec(line)
    if (begun !== -1 && rowsIn(line) !== null) row = true
    if (foot !== null && begun !== -1 && row && (head === -1 || head > foot.index)) {
      for (let k = begun; k <= i; k++) gone.set(k, { from: k === begun ? lines[k]!.search(HEADER) : 0, to: k === i ? foot.index + foot[0].length : lines[k]!.length })
    }
    if (foot !== null) { begun = -1; row = false }
    if (head !== -1 && (foot === null || head > foot.index)) { begun = i; row = false }
  }
  return lines.map((line, i) => {
    const g = gone.get(i)
    if (g !== undefined && !/^[\s+-]*$/.test(line)) return `${line.slice(0, g.from)}${PRIVATE}${line.slice(g.to)}`
    return withoutRows(redactSecrets(given[i] as string).text)
  })
}

export type CutEnds = { start?: 'word' | 'line' | false; end?: boolean }

/**
 * M1400. `redactSecrets` for a text that is only a PART of what was there. A rule knows a key by its whole shape, so a
 * text cut first and scrubbed after shows the half the cut left. Say which ends were cut; `line` is a cut between two lines.
 *
 * Unlike `redactSecrets` it drops: the half goes with no placeholder, since what it was cannot be named, and at the
 * start an ordinary word goes too. Colours go as well, because one could stand in that half. Scrub BEFORE you put a
 * "…" at the cut: with it the text no longer ends in the half.
 */
export function redactCut(text: string, cut: CutEnds): Redaction {
  // A code can be what was cut in half, and then it is no code and hides the key beside it.
  let plain = text.replace(CODE, '')
  if (cut.end === true) plain = plain.replace(/(?:[\x1b\x9b][[()?0-9;:]{0,60}|\x1b\][^\x07\x1b]{0,400})$/, '')
  if (cut.start === 'word') plain = plain.replace(/^(?:\[?\??[0-9;:]{0,60}[mKhl]|[()*+][A-Z0-9])/, '')
  const { text: whole, count } = redactSecrets(plain)
  let out = cut.start || cut.end === true ? withoutRows(whole) : whole
  if (cut.start === 'word' && !out.startsWith('[redacted')) out = withoutHalfAtStart(out)
  if (cut.end === true) out = withoutHalfAtEnd(out)
  return { text: out, count: count + (out === whole ? 0 : 1) }
}

/** How much more than it needs a clip reads. Keys shrink to their placeholders, and with less the line would come out short. */
const AHEAD = 4000

/** Scrubbed first and clipped after, without reading all of a long text. Not for text a person is to act on: it says nothing of what it left out. */
export function redactClip(raw: string, max: number): string {
  const seen = raw.slice(0, max + AHEAD)
  const all = redactCut(seen, { end: seen.length < raw.length }).text, out = all.slice(0, max)
  // Not inside a placeholder: half of one says nothing.
  const half = out.lastIndexOf('[')
  return half !== -1 && all.startsWith('[redacted', half) && !out.includes(']', half) ? out.slice(0, half) : out
}
