import type { Period, Question, Subject, Topic } from './types'

/**
 * M1230. WHAT A SENTENCE IN THE PROMPT BAR IS: a question the record answers, a
 * question that needs judgment, or work.
 *
 * Getting it wrong costs one way more than the other: a question taken for work
 * can start agents, and work taken for a question loses nothing. But an answer
 * to a question nobody asked is a wrong answer. So a question the record
 * answers must be WHOLLY one of these forms, with every name in it known: "why
 * did the login page fail?" is not answered about something else because no
 * task is called that. What is left over goes to judgment, which can say it
 * does not know.
 */

export interface Name { text: string; kind: 'work' | 'agent' | 'room' | 'file'; id: string; /** The room a task is in. */ roomId?: string }
export interface Found { from: number; to: number; name: Name; /** Others called the same. */ also: Name[] }

const WORD = /[\p{L}\p{N}_]/u
/** Words a sentence needs for itself: nobody means an agent called It. */
const COMMON = new Set(['it', 'this', 'that', 'the', 'a', 'an', 'i', 'me', 'my', 'you', 'we', 'us', 'they', 'who', 'what', 'why', 'how', 'is', 'are', 'did', 'do', 'does', 'has', 'have', 'cost', 'today', 'yesterday', 'everything', 'anything', 'waiting', 'stuck', 'lead', 'and', 'or', 'to', 'in', 'on', 'for', 'of'])

/** A file as people type one: with a folder or a known ending. */
const FILE = /(?<![\p{L}\p{N}_@:/.-])(?:\.{0,2}\/)?(?:[\w@.-]+\/)*[\w@-][\w@.-]*\.(?:tsx?|jsx?|cjs|mjs|json|css|scss|html|md|mdx|py|rb|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|php|sh|zsh|sql|ya?ml|toml|vue|svelte|txt|lock)(?![\p{L}\p{N}_/-]|\.\w)/gu

/** Every known name in the text, longest first where two overlap, in order. The prompt bar tints these. */
export function namesIn(text: string, names: readonly Name[]): Found[] {
  // Letter by letter: one whose small form is longer would put every mark after it in the wrong place.
  const hay = text.replace(/\p{Lu}/gu, (c) => (c.toLowerCase().length === c.length ? c.toLowerCase() : c))
  const found: Found[] = []
  const free = (from: number, to: number): boolean => found.every((f) => to <= f.from || from >= f.to)
  const said = new Map<string, Name[]>()
  for (const n of names) {
    const key = n.text.trim().toLowerCase()
    if (key.length < 2 || COMMON.has(key)) continue
    const had = said.get(key)
    if (had === undefined) said.set(key, [n]); else if (!had.some((x) => x.kind === n.kind && x.id === n.id)) had.push(n)
  }
  for (const [key, [name, ...also]] of [...said].sort((a, b) => b[0].length - a[0].length)) {
    for (let at = hay.indexOf(key); at !== -1; at = hay.indexOf(key, at + 1)) {
      const to = at + key.length
      const edge = !(WORD.test(hay[at - 1] ?? '') && WORD.test(key[0] as string)) && !(WORD.test(hay[to] ?? '') && WORD.test(key[key.length - 1] as string))
      if (edge && free(at, to)) found.push({ from: at, to, name: name as Name, also })
    }
  }
  for (const m of text.matchAll(FILE)) if (free(m.index, m.index + m[0].length)) found.push({ from: m.index, to: m.index + m[0].length, name: { text: m[0], kind: 'file', id: m[0] }, also: [] })
  return found.sort((a, b) => a.from - b.from)
}

/* ── The forms ───────────────────────────────────────────────────────────── */

/** `#0` is the first name in the sentence. */
const S = '(this(?: task| work| room| change)?|it|that|the (?:task|work|room|change)|#\\d+)'
const WHEN = '(?: (today|yesterday|this morning|this week|so far today|since yesterday|so far|in total|altogether|lately|recently))?'
const FORMS: readonly (readonly [Topic | 'merged' | 'landed', RegExp])[] = ([
  ['merged', `what(?: has| have| was| were)?(?: been)? (?:merged|accepted)(?: (?:in|on|to|with) ${S})?${WHEN}`],
  ['changed', `what(?: has| have)?(?: been)? (?:changed|happened|finished)(?: (?:in|on|to|with) ${S})?${WHEN}`],
  ['changed', `what (?:was|got|has been|have been|is) (?:done|finished|built|new)(?: (?:in|on|to|with) ${S})?${WHEN}`],
  ['changed', `what did ${S} (?:do|change|build|finish)${WHEN}`],
  ['changed', `what (?:did|have) (?:i|we|you|they|the agents|everybody|everyone) (?:miss|missed|do|done|change|changed|get done|build|built|finish|finished)${WHEN}`],
  ['failed', `why (?:did|does|has|is|was) ${S} (?:fail|failed|failing|break|broken|broke|red|sent back|come back)(?: again)?`],
  ['failed', `why ${S} (?:failed|broke|is failing|is broken)(?: again)?`],
  ['stuck', `why (?:did|does|has|is|was) ${S} (?:stop|stopped|blocked|stuck|held up|not moving)(?: again)?`],
  ['failed', `(?:what|why) (?:is|was|went) wrong(?: (?:with|in) ${S})?`],
  ['failed', `what (?:failed|broke|has failed)(?: (?:in|with) ${S})?${WHEN}`],
  ['failed', 'why did (?:the )?(?:tests?|checks?|build) (?:fail|break)'],
  ['cost', `(?:what|how much) (?:did|does|has|have|is|was) ${S} (?:cost|costing|costed|spent|spend|used)${WHEN}`],
  ['cost', `(?:what|how much) (?:did|does|has|have|is) (?:everything|all of (?:it|this)|all this) (?:cost|costing)${WHEN}`],
  ['cost', `how much (?:did|have|has) (?:i|we) (?:spend|spent)(?: on ${S})?${WHEN}`],
  ['cost', `(?:what is|how much is) the (?:total )?cost(?: of ${S})?${WHEN}`],
  ['stuck', `(?:who|what|which agents?|which tasks?) (?:is|are) (?:stuck|blocked|held up|not moving)(?: (?:in|on) ${S})?`],
  ['stuck', `(?:is )?(?:anyone|anybody|anything|${S}) (?:stuck|blocked|held up)(?: (?:in|on) ${S})?`],
  ['waiting', `what(?: all)? (?:is|are) waiting(?: (?:for|on) me)?(?: in ${S})?`],
  ['waiting', `(?:what|who) (?:needs|is waiting (?:for|on)) (?:me|my (?:answer|attention|decision|input|review))(?: in ${S})?`],
  ['waiting', 'what do (?:you|they|the agents) need(?: from me)?'],
  ['waiting', 'what (?:do i|should i|must i) (?:need to |have to )?(?:do|decide|answer|review|look at)(?: now| next)?'],
  ['waiting', '(?:is|does) (?:anything|anyone|anybody)(?: is)? (?:need|waiting for|waiting on) me(?: now)?'],
  ['safe', `(?:is|are) ${S} (?:safe|ready|ok|okay|good|fine)(?: to (?:accept|merge|land|ship|go))?`],
  ['safe', `(?:is|are) (?:they|these|those|everything|anything) (?:safe|ready|ok|okay|good|fine) to (?:accept|merge|land|ship)`],
  ['safe', `(?:can|should|may) i (?:safely )?(?:accept|merge|land) ${S}(?: now)?`],
  ['safe', `(?:can|should|may|could) ${S} (?:safely )?be (?:safely )?(?:accepted|merged|landed|shipped)(?: now)?`],
  ['landed', `(?:has|is|was) ${S} (?:been )?(?:merged|accepted|landed|shipped)(?: yet| already)?`],
  ['safe', 'what (?:can|should) i (?:safely )?(?:accept|merge|land)(?: now)?']
] as const).map(([topic, form]) => [topic, new RegExp(`^${form}$`)] as const)

/** One word is enough for these, with its question mark: without one it may be the name of a task. */
const SHORT: readonly (readonly [Topic, RegExp])[] = ([
  ['changed', '(?:any )?(?:status|news|progress|updates?|status update)'],
  ['cost', '(?:the )?(?:costs?|price|spend)(?: so far)?|how much(?: so far)?'],
  ['stuck', 'stuck|blocked|any (?:problems?|trouble|blockers?)'],
  ['waiting', 'anything (?:for me|waiting)'],
  ['failed', 'what broke|any failures?']
] as const).map(([topic, form]) => [topic, new RegExp(`^(?:${form})$`)] as const)

const PERIOD: Record<string, Period> = { today: 'day', 'this morning': 'day', 'so far today': 'day', yesterday: 'yesterday', 'since yesterday': 'since', 'this week': 'week', lately: 'week', recently: 'week' }
/** What these questions are about when nobody says when. */
const USUAL: Record<Topic, Period> = { changed: 'day', failed: 'all', cost: 'all', stuck: 'all', waiting: 'all', safe: 'all' }

/** Where the person is, which is what "this" means. */
export interface Here extends Subject { at: number }

export type Read =
  | { kind: 'known'; question: Question }
  /** Two things here are called that. */
  | { kind: 'which'; text: string; names: Name[] }
  /** A question, and not one the record alone answers. */
  | { kind: 'judge'; found: Found[] }
  | { kind: 'work' }

/** Asks somebody to DO something, however politely, or offers it: "can you add…?", "how about…?", "why not…?". */
const WANTS = /^(?:(?:can|could|would|won't|can't|couldn't) (?:you|we|somebody|someone|the)\b|will (?:you|we|somebody|someone)\b|(?:how|what) about\b|why (?:not|don't)\b|shall we\b|should(?:n't)? (?:we|there)\b|let's\b|do(?: not|n't)\b|please\b|(?:can|could|will|would) #\d+ (?:please )?(?:add|fix|make|build|change|remove|write|update|do|try|review|take|start|stop|move|rename)\b)/
const ASKS = /^(?:who|whose|what|why|when|where|which|how|any|am|(?:is|are|was|were|did|does|do|has|have|had|can|could|will|would|should|might)(?:n't)?|can't|won't)\b/
/** The same with no question mark, which most people leave out: only what cannot be anything else. "When it is done, deploy" is not a question. */
const PLAINLY = /^(?:(?:who|whose|what(?: (?!(?:the|an?|this|that|it|i|we|you|they)\b)\S+)?|why|when|where|which(?: \S+)?|how(?: (?:much|many|long|far|often|big))?) (?:is|are|was|were|did|does|do|has|have|had|can|could|will|would|should)|(?:is|are|was|were|did|does)(?:n't)?|has (?:this|it|that|the|any\w+))\b(?!.*[,;:]|.* (?:should|must|needs? to) be\b|.* make (?:it|them|this|that)\b|.* (?:and|then) (?:then |please )?(?:fix|add|make|do|change|remove|start|try|tell|stop)\b)/

function plain(text: string): string {
  return text.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”"]/g, '').replace(/\b(what|who|why|how|that|it)'s\b/g, '$1 is').replace(/\bwhats\b/g, 'what is').replace(/\bwhos\b/g, 'who is')
    .replace(/#(\d+)'s\b/g, '#$1').replace(/\s+/g, ' ').trim()
    .replace(/^(?:(?:hey|ok|okay|so|and),? )*(?:lead\b[,:]? ?)?(?:please )?/, '').replace(/^(?:tell|show) me (?=(?:who|what|why|how|which|whether)\b)/, '').replace(/(?:,? please)?[\s?!.…]*$/, '')
}

export function readQuestion(text: string, names: readonly Name[], here: Here): Read {
  const said = text.trim()
  if (said === '' || said.length > 300 || /\n/.test(said)) return { kind: 'work' }
  const found = namesIn(said, names.filter((n) => n.kind !== 'file'))
  let masked = ''
  let last = 0
  // A sign a person typed is not one of ours.
  const own = (s: string): string => s.replace(/#/g, ' ')
  found.forEach((f, i) => { masked += `${own(said.slice(last, f.from))}#${i}`; last = f.to })
  masked = plain(masked + own(said.slice(last)))
  // As it was typed first: a task called "What's new" must not take the question of that name.
  const bare = plain(own(said))
  // One called "The change" is what "the change" names.
  const called = found.some((f) => /^the (?:task|work|room|change)$/i.test(f.name.text.trim()))
  for (const [of, form] of FORMS) {
    const m = (called ? null : form.exec(bare)) ?? form.exec(masked)
    if (m === null) continue
    const parts = m.slice(1).filter((x): x is string => x !== undefined)
    const subject = parts.find((p) => /^(?:#\d+|this|it|that|the )/.test(p) && !(p in PERIOD)), when = parts.find((p) => p in PERIOD || /^(?:so far|in total|altogether)$/.test(p))
    const about = aboutOf(of === 'merged' ? 'changed' : of === 'landed' ? 'safe' : of, subject, found, here)
    if ('which' in about) return { kind: 'which', text: about.which[0]?.text ?? '', names: about.which }
    // Of a room or an agent, "merged?" asks what was.
    const topic: Topic = of === 'merged' || (of === 'landed' && about.subject.itemId === undefined) ? 'changed' : of === 'landed' ? 'safe' : of
    const named = when === undefined ? undefined : PERIOD[when] ?? 'all'
    // "Is Ada ok?" asks after Ada, not whether what it made may be merged.
    const after = of === 'safe' && about.subject.agentId !== undefined && !/ (?:to |accept|merge|land)/.test(m[0])
    return { kind: 'known', question: { topic: after ? 'stuck' : topic, ...(of === 'merged' || of === 'landed' ? { only: 'merged' as const } : {}), about: about.subject, period: named ?? (of === 'landed' ? 'all' : USUAL[topic]), ...(named === undefined && of !== 'landed' ? { loose: true as const } : {}), askedAt: here.at } }
  }
  const short = /\?\s*$/.test(said) ? SHORT.find(([, form]) => form.test(bare)) : undefined
  if (short !== undefined && found.length === 0) return { kind: 'known', question: { topic: short[0], about: short[0] === 'waiting' || here.roomId === undefined ? {} : { roomId: here.roomId }, period: USUAL[short[0]], loose: true, askedAt: here.at } }
  // More than one sentence tells as well as asks, and what it tells may be work.
  const one = !/[.!?]\s+\S/.test(said)
  return one && !WANTS.test(bare) && !WANTS.test(masked) && (/\?\s*$/.test(said) ? ASKS.test(bare) : PLAINLY.test(bare)) ? { kind: 'judge', found: namesIn(said, names) } : { kind: 'work' }
}

const subjectOf = (n: Name): Subject => (n.kind === 'work' ? { itemId: n.id, ...(n.roomId === undefined ? {} : { roomId: n.roomId }) } : n.kind === 'agent' ? { agentId: n.id } : { roomId: n.id })

function aboutOf(topic: Topic, subject: string | undefined, found: readonly Found[], here: Here): { subject: Subject } | { which: Name[] } {
  // One thing, never a task and an agent both: on a screen "this" is the task in its hands, and the agent when it has none.
  const place: Subject = { ...(here.roomId === undefined ? {} : { roomId: here.roomId }), ...(here.itemId !== undefined ? { itemId: here.itemId } : here.agentId !== undefined ? { agentId: here.agentId } : {}) }
  // Nothing named: the room you are in, or everything. "This" is whatever is in front of you.
  if (subject === undefined && topic === 'waiting') return { subject: {} } // what waits for you waits wherever you are
  if (subject === undefined || /\broom$/.test(subject)) return { subject: here.roomId === undefined ? {} : { roomId: here.roomId } }
  if (!subject.startsWith('#')) return { subject: place }
  const f = found[Number(subject.slice(1))] as Found
  const all = [f.name, ...f.also]
  if (all.length === 1) return { subject: subjectOf(f.name) }
  // The one in this room is the one that is meant.
  const near = all.filter((n) => here.roomId !== undefined && n.roomId === here.roomId)
  return near.length === 1 ? { subject: subjectOf(near[0] as Name) } : { which: all }
}
