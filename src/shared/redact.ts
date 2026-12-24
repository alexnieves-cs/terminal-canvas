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
 * Imports nothing; plain-node checked in verify:usage and verify-one-redact.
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

/** PGP's says BLOCK after it. */
const HEADER = /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/, FOOTER = /-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/

/** A private key, header to footer, whatever is inside it. By hand: as one pattern, a thousand headers with no footer is a thousand readings to the end. */
function envelopes(text: string): Cut[] {
  const cuts: Cut[] = [], begin = new RegExp(HEADER, 'g'), end = new RegExp(FOOTER, 'g')
  for (let b = begin.exec(text); b !== null; b = begin.exec(text)) {
    end.lastIndex = begin.lastIndex
    if (end.exec(text) === null) break
    cuts.push({ from: b.index, to: end.lastIndex, put: '[redacted private key]' })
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
  for (const cuts of [envelopes, jwts, ...RULES.map((r) => (t: string) => found(t, r))]) {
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

/** Colours, "clear to the end of the line" and character sets: what a tool puts inside a word. A code that moves the cursor parts two words, and stays. */
const CODE = /(?:\x1b\[|\x9b)[0-9;:]*[mK]|\x1b[()][A-Z0-9]/g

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

const KEY_BEGINS = /gh[pousr]_|github_pat_|sk-|[sr]k_(?:live|test)_|xox[abpors]-|AKIA|AIza|glpat-|npm_|hf_|eyJ/

/** M1400. What a cut left of a key at the end: it began, and the rest is not here, so no rule knows it. */
function withoutHalfAtEnd(text: string): string {
  let out = text
  const header = HEADER.exec(out)
  // Whole envelopes are gone by now, so a header that is left has no footer.
  if (header !== null) out = `${out.slice(0, header.index)}[redacted private key]`
  const word = runAtEnd(out, /[\w.-]/), key = KEY_BEGINS.exec(out.slice(word))
  if (key !== null) return out.slice(0, word + key.index)
  const token = runAtEnd(out, /[\w.~+/=-]/)
  if (/Bearer\s+$/.test(out.slice(Math.max(0, token - 20), token))) return out.slice(0, token)
  // `://user:pass` with its `@` cut off. A port looks the same and goes too; the host stays.
  const user = runAtEnd(out, /[^\s/@]/), colon = out.indexOf(':', user)
  return colon !== -1 && out.slice(Math.max(0, user - 3), user) === '://' ? out.slice(0, colon) : out
}

/** The same at the start. `line`: the cut fell between two lines, so only a private key can be in two. */
function withoutHalfAtStart(text: string, at: 'word' | 'line'): string {
  let out = text
  const footer = FOOTER.exec(out)
  if (footer !== null) out = `[redacted private key]${out.slice(footer.index + footer[0].length)}`
  else {
    // Longer than all that was kept: rows of its body, and neither end.
    const body = /^[A-Za-z0-9+/=]{0,76}(?:\r?\n[A-Za-z0-9+/=]{60,76})+(?=\r?\n|$)/.exec(out)
    if (body !== null) out = `[redacted private key]${out.slice(body[0].length)}`
  }
  if (at === 'line' || out.startsWith('[redacted private key]')) return out
  // The end of a key says nothing of what it is, so the word goes; and the end of a password goes up to its `@`.
  out = out.replace(/^:?\/{0,2}[^\s/@]{0,200}@/, '')
  // `earer <token>`: a bearer token is known only by the word before it.
  return out.replace(/^(?:e?a?r?e?r)?\s+[A-Za-z0-9._~+/=-]{16,}|^[\w.~+/=-]+/, '')
}

/**
 * M1400. `redactSecrets` for a text that is only a PART of what was there. A rule knows a key by its whole shape, so a
 * text cut first and scrubbed after shows the half the cut left. Say which ends were cut. Colours go: they could stand in that half.
 */
export function redactCut(text: string, cut: { start?: 'word' | 'line' | false; end?: boolean }): Redaction {
  // A colour can be what was cut in half, and then it is no colour and hides the key beside it.
  let plain = text.replace(CODE, '')
  if (cut.end === true) plain = plain.replace(/[\x1b\x9b][[()0-9;:]{0,60}$/, '')
  if (cut.start === 'word') plain = plain.replace(/^\[?[0-9;:]{0,60}[mK]/, '')
  const { text: whole, count } = redactSecrets(plain)
  let out = whole
  if (cut.start) out = withoutHalfAtStart(out, cut.start)
  if (cut.end === true) out = withoutHalfAtEnd(out)
  return { text: out, count: count + (out === whole ? 0 : 1) }
}

/** How much more than it needs a clip reads, so that keys which shrink to their placeholders do not bring the cut into view. */
const AHEAD = 4000

/** Scrubbed first and clipped after, without reading all of a long text. Not for text a person is to act on: it says nothing of what it left out. */
export function redactClip(raw: string, max: number): string {
  const seen = raw.slice(0, max + AHEAD)
  return redactCut(seen, { end: seen.length < raw.length }).text.slice(0, max)
}
