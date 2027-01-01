import type { AnswerMark } from './answers'
import type { DecideAct, DecideShort } from './decide'
import { LEAD_GOAL_MAX } from './lead/plan'
import { ROOM_TEXT_MAX } from './rooms'
import type { Heard, ListenAnswer, QuickVoice, VoiceAct } from './voice-speech'

/**
 * M1260. WHAT THE MENU BAR PANEL AND THE APP'S OWN WINDOW SAY TO EACH OTHER.
 *
 * The panel is a second window with nothing of its own: no rooms, no agents, no
 * files. The rooms, the lead and Accept all run in the app's window, hidden or
 * not, so main carries a sentence from the panel to that window and the answer
 * back (`main/voice-panel.ts`). These are the only shapes that cross.
 */

/** `Place` in `renderer/one/contract.ts`, written again: main has no way to the window's types. A new level there does not compile in `one/voice` until it is here. */
export type QuickPlace =
  | { level: 'floor' }
  | { level: 'room'; roomId: string }
  | { level: 'screen'; roomId: string; panelId: string }
  | { level: 'proof'; roomId: string; itemId: string }

/** One thing that waits for the person. */
export interface QuickWait {
  id: string
  /** The room's name. */
  room: string
  /** A sentence: what it is and what it asks. */
  line: string
  /** Where the app shows it whole. */
  place: QuickPlace
  /** A plan that has not been started. It can be read and started from here. */
  plan?: QuickPlan
  /** M1261. It can be looked at and answered from here: its id at the door for that (`shared/decide.ts`). */
  decide?: string
}
export interface QuickPlan {
  draftId: string
  why: string
  tasks: { title: string; checks: string[] }[]
  /** Which version was drawn. Start is refused when the plan is another one by then. */
  version: string
  /** Why it cannot be started from here: a task nothing would check, a start that failed. */
  not?: string
}
export interface QuickRoom { id: string; name: string; line: string; /** An agent has something in its hands. */ working: boolean; /** Something in it is in `waits`. */ waits: boolean }

/** What the app's window knows, as the panel shows it. */
export interface QuickView {
  theme: 'light' | 'dark'
  contrast: boolean
  /** Null while the rooms have not been read. */
  rooms: QuickRoom[] | null
  waits: QuickWait[]
  /** The repository new work would go in. Absent: nobody has said, and the app has to ask. */
  folder?: { path: string; name: string }
}

/** What the app's window keeps main told of. `view` is null while nobody looks at the panel: working it out costs something. */
export interface QuickNews {
  /** There is work that would stop with the window, so closing it hides it. */
  going: boolean | null
  view: QuickView | null
}

/** M1261. What may be answered from the panel. Anything else is answered in the app. */
export const QUICK_ACTS = ['accept', 'send-back', 'allow', 'deny'] as const satisfies readonly DecideAct[]
export type QuickAct = (typeof QUICK_ACTS)[number]
/** One thing that waits, read a moment ago. `key` is good for one answer, about exactly this. */
export interface QuickLook { short: DecideShort; key: string }
/** What the lead answered. `said` is whole sentences; each card is a way to check them. */
export interface QuickTold { asked: string; said: string; cards: { id: string; title: string; line: string; mark: AnswerMark; place: QuickPlace }[] }

export type QuickAsk =
  /** A question is answered. Anything else is a new room, in `folder`: the repository that was on the panel, and another one by then is refused. Absent: the app asks for it. `question`: the button said Ask, so nothing may start from it. */
  | { kind: 'say'; text: string; folder?: string; question?: true }
  /** The words go to the app's own prompt bar, and the app comes forward: it can ask for what the panel cannot. */
  | { kind: 'hand'; text: string }
  | { kind: 'begin'; draftId: string; version: string }
  | { kind: 'go'; place: QuickPlace }
  /** These two are main's own, through the door for answers from outside the window. */
  | { kind: 'look'; id: string }
  | { kind: 'decide'; key: string; act: QuickAct; words?: string }
export type QuickAnswer = { ok: true; said: string; /** The app has something to ask, so it comes forward. */ open?: true; told?: QuickTold; look?: QuickLook } | { ok: false; reason: string; /** It was asked as a question and is work. */ work?: true }

/** Main to the app's window. `watch`: somebody is looking at the panel, or has stopped. */
export type QuickToWindow = { kind: 'watch'; on: boolean } | /** Whether nobody sees that window. */ { kind: 'away'; on: boolean } | QuickAsk

/** What the panel is told besides the view. */
export interface QuickPanelState {
  /** `opening`: the app's window is being started, out of sight, or its rooms are still being read. */
  app: 'opening' | 'here' | /** They have not come for half a minute. */ 'stuck'
  view: QuickView | null
  /** The window has just been closed with work going on: said once. */
  stayed: boolean
  /** M1262. Whether it can be talked to. */
  voice: QuickVoice
}

/** All the panel can do: hear where things stand, ask for a few things, close itself, say how tall it is, and hand over what the microphone hears while it is open. */
export interface QuickBridge {
  hello(): Promise<QuickPanelState>
  ask(ask: QuickAsk): Promise<QuickAnswer>
  close(): void
  size(height: number): void
  onState(listener: (state: QuickPanelState) => void): () => void
  /** It has just been opened: the keyboard goes to the prompt. */
  onShown(listener: () => void): () => void
  /** It has just been put away: nothing listens or speaks after this. */
  onGone(listener: () => void): () => void
  voice(act: VoiceAct): void
  /** Before the microphone is opened. The words come by `onHeard`, under this name. */
  listen(id: string): Promise<ListenAnswer>
  sound(id: string, samples: Float32Array): void
  done(id: string): void
  drop(id: string): void
  onHeard(listener: (heard: Heard) => void): () => void
}

export const QUICK_TEXT_MAX = LEAD_GOAL_MAX
export const QUICK_BACK_MAX = ROOM_TEXT_MAX
/** An id at that door is two others, written out. */
const DOOR_ID_MAX = 2000

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const id = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 200

function parsePlace(v: unknown): QuickPlace | null {
  if (!isRecord(v)) return null
  if (v.level === 'floor') return { level: 'floor' }
  if (!id(v.roomId)) return null
  if (v.level === 'room') return { level: 'room', roomId: v.roomId }
  if (v.level === 'screen' && id(v.panelId)) return { level: 'screen', roomId: v.roomId, panelId: v.panelId }
  if (v.level === 'proof' && id(v.itemId)) return { level: 'proof', roomId: v.roomId, itemId: v.itemId }
  return null
}

/** What came from the panel, field by field, or null. Main asks the app nothing it did not read here. */
export function parseQuickAsk(v: unknown): QuickAsk | null {
  if (!isRecord(v)) return null
  if (v.kind === 'say') {
    if (typeof v.text !== 'string' || v.text.trim() === '' || v.text.length > QUICK_TEXT_MAX) return null
    const said = { kind: 'say' as const, text: v.text, ...(v.question === true ? { question: true as const } : {}) }
    if (v.folder === undefined) return said
    return typeof v.folder === 'string' && v.folder !== '' && v.folder.length <= 4096 ? { ...said, folder: v.folder } : null
  }
  if (v.kind === 'hand') return typeof v.text === 'string' && v.text.length <= QUICK_TEXT_MAX ? { kind: 'hand', text: v.text } : null
  if (v.kind === 'begin') return id(v.draftId) && id(v.version) ? { kind: 'begin', draftId: v.draftId, version: v.version } : null
  if (v.kind === 'go') { const place = parsePlace(v.place); return place === null ? null : { kind: 'go', place } }
  if (v.kind === 'look') return typeof v.id === 'string' && v.id !== '' && v.id.length <= DOOR_ID_MAX ? { kind: 'look', id: v.id } : null
  if (v.kind === 'decide') {
    const act = QUICK_ACTS.find((a) => a === v.act)
    if (!id(v.key) || act === undefined) return null
    if (act !== 'send-back') return { kind: 'decide', key: v.key, act }
    return typeof v.words === 'string' && v.words.trim() !== '' && v.words.length <= QUICK_BACK_MAX ? { kind: 'decide', key: v.key, act, words: v.words } : null
  }
  return null
}
