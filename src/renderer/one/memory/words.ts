import { ago, brief, count, listed, quoted } from '@shared/answers/words'
import type { AgentId, RoomNote, RuleLife, Suggestion } from '@shared/rooms'

/** What the memory says about a rule, in sentences. No figures and no states: a person reads them once. */

export interface Who { name: (agent: AgentId) => string; title: (itemId: string) => string; now: number }

/** In the words that were said, and closed like a sentence: another one may follow. */
const quote = (words: string, max = 240): string => { const q = quoted(brief(words, max)); return /[.!?…]\W?$/.test(q) ? q : `${q}.` }

/** The moment that taught it. */
export function taughtBy(note: RoomNote, { name, title, now }: Who): string {
  const t = note.taught
  if (t === undefined) return `You wrote it ${ago(note.at, now)}.`
  const who = t.by === 'you' ? 'you' : t.by === 'lead' || t.by === 'import' ? '' : name(t.by)
  if (t.itemId === undefined) return t.by === 'import' ? `It came with this room, and was written ${ago(t.at, now)}: ${quote(t.words)}` : `${t.by === 'lead' ? 'The lead wrote it down' : `${who} wrote it down`} ${ago(t.at, now)}: ${quote(t.words)}`
  return t.by === 'you' ? `You sent ${quoted(title(t.itemId))} back ${ago(t.at, now)}: ${quote(t.words)}` : `It went wrong in ${quoted(title(t.itemId))} ${ago(t.at, now)}: ${quote(t.words)}`
}

export function givenTo(life: RuleLife, { name }: Who): string {
  if (life.told.length === 0) return 'Nobody has been given it yet.'
  const agents = [...new Set(life.told.map((t) => t.agent))].map(name), work = new Set(life.told.map((t) => t.itemId)).size
  return `Given to ${listed(agents)}, for ${count(work, 'task')}.`
}

export function lastMattered(life: RuleLife, { name, title, now }: Who): string {
  const m = life.mattered
  if (m === undefined) return life.told.length === 0 ? '' : 'It has not come up in a check yet.'
  return `Last came up ${ago(m.at, now)}: ${name(m.agent)} found it ${m.kept ? 'kept' : 'broken'} in ${quoted(title(m.itemId))}${m.how === undefined ? '.' : `. ${quote(m.how, 160)}`}`
}

/** Why something is offered as a rule. */
export function offered(s: Suggestion, { name, title, now }: Who): string {
  const drafted = s.drafted === undefined ? '' : s.by === 'you' ? ` ${name(s.drafted)} fixed it and put it this way:` : ` ${name(s.drafted)} suggests:`
  return `${s.by === 'you' ? `You sent ${quoted(title(s.itemId))} back ${ago(s.at, now)}` : `${quoted(title(s.itemId))} went wrong ${ago(s.at, now)}`}: ${quote(s.words)}${drafted}`
}
