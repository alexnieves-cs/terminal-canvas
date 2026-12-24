import type { ApprovalRisk } from './approval-risk'

/**
 * M1210. DECIDING FROM OUTSIDE THE WINDOW: what waits for the person, a short
 * proof of one, and an answer. The menu bar and the phone both come through
 * here, so there is one set of rules for an answer that is given without the
 * work in front of you.
 *
 * Main asks and the window answers, because the rooms, the receipt and Accept
 * live there. The window decides nothing new either: an answer is the same
 * press the proof or the room has, made on the version that was shown.
 *
 * Pure. `scripts/verify-one-decide.cjs`.
 */

/** What an answer can be. There is no "accept anyway": work with something still unproven is accepted in the window, with all of it in front of you. */
export type DecideAct = 'accept' | 'send-back' | 'send-back-plain' | 'allow' | 'deny'

/** Send back with no words of yours, for a place whose words nobody can vouch for. */
export const SEND_BACK_PLAIN = 'I looked at this from outside the app and I am not accepting it yet. Go over it again against what was asked, and I will say more at the Mac.'

export interface DecideItem {
  /** The same thing has the same id for as long as it waits. */
  id: string
  /**
   * `work` is finished and yours to accept; `stopped` cannot go on until you choose in the app who has it next.
   * `plan`, `question` and `sign-in` are only ever answered in the app: they have to be read, or name a credential.
   */
  kind: 'work' | 'stopped' | 'request' | 'question' | 'plan' | 'sign-in'
  title: string
  /** One line: why it waits. */
  why: string
  /** Who brings it. */
  who?: string
  room?: { id: string; name: string }
  since?: number
}

export interface DecideRoom { id: string; name: string; goal: string; /** One line: who is at work, and what waits. */ state: string }

/** `note`: "new", "binary", or the name it had. A new file that is not committed yet has no counts, and that is not nought. */
export interface DecideFile { path: string; added: number; removed: number; note?: string }

/** The proof, short. Everything on it was recorded; what was not is absent, or said to be missing. */
export interface DecideShort {
  item: DecideItem
  /** Where it stands, as the proof says it. */
  standing?: string
  asked?: string
  changed?: { files: number; added: number; removed: number; /** Absent when they could not be read. */ list?: DecideFile[]; /** How many more there are than the list names. */ more?: number }
  /** Who built it, broke it, fixed it and read it, oldest first. `said` is the agent's own words, and must be shown as such. */
  story: { did: string; said: string[]; saw: string[] }[]
  checks: { command: string; outcome: string; onThisChange: boolean }[]
  /** What is still unproven. */
  open: string[]
  costUsd?: number
  costPartial?: true
  /** What Accept would do, naming both branches. */
  landing?: string
  /** What an agent asks to do, whole. */
  request?: { tool: string; action: string; rest?: string; risk: ApprovalRisk }
  /** What may be answered from here. */
  can: DecideAct[]
  /** Why something that could be expected is not in `can`. */
  cannot?: string
}

/* ── Between main and the window ─────────────────────────────────────────── */

/** Exactly what was on show. The window makes it and compares it; main only keeps it. */
export interface DecideSubject {
  /** The work or the request itself. Any answer needs this to be the same. */
  thing: string
  /** Where it would land and what was open. Accept needs this too. */
  landing?: string
}

export type DecideAsk =
  | { kind: 'list' }
  | { kind: 'show'; id: string }
  | { kind: 'answer'; id: string; subject: DecideSubject; act: DecideAct; words?: string }

/** Why not, for whoever has to act on it. `moved`: look again. `answered`: somebody was faster. `quiet`: no answer came, so it may have gone through. */
export type DecideNo = 'closed' | 'quiet' | 'gone' | 'moved' | 'answered' | 'old' | 'refused'

export type DecideReply =
  | { kind: 'list'; items: DecideItem[]; rooms: DecideRoom[] }
  | { kind: 'show'; short: DecideShort; subject: DecideSubject }
  /** `itemId`: the task it was about, for main's record. */
  | { kind: 'done'; said: string; itemId?: string }
  | { kind: 'no'; no: DecideNo; reason: string }

/* ── Ids ─────────────────────────────────────────────────────────────────── */

export const workId = (itemId: string): string => `work/${encodeURIComponent(itemId)}`
export const askId = (panelId: string, requestId: string): string => `ask/${encodeURIComponent(panelId)}/${encodeURIComponent(requestId)}`

export function readId(id: string): { itemId: string } | { panelId: string; requestId: string } | null {
  try {
    const [kind, a, b, ...more] = id.split('/')
    if (more.length > 0 || a === undefined || a === '') return null
    if (kind === 'work') return b === undefined ? { itemId: decodeURIComponent(a) } : null
    return kind === 'ask' && b !== undefined && b !== '' ? { panelId: decodeURIComponent(a), requestId: decodeURIComponent(b) } : null
  } catch { return null }
}
