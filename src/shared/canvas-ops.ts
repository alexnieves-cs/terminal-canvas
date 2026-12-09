/**
 * The shared canvas's operations and who may perform them. Pure, and free of
 * yjs on purpose: the renderer imports this to decide whether a gesture may
 * START (a viewer's drag never lifts the panel), main imports it to gate every
 * write it makes into the workspace Y.Doc, and the collab server imports it to
 * gate every update a client sends. ONE table, three enforcers — a rule
 * written twice is a rule that drifts, and the server's copy is the one that
 * cannot be bypassed by a modified client.
 *
 * The doc-side half (reading a Y.Doc, turning a raw update back into these
 * ops) is canvas-doc.ts, which main and the server import and the renderer
 * never does.
 */

import type { Connector, ShapeRecord } from './flowchart'

/**
 * A person's role in ONE shared workspace (supabase workspace_members), not
 * their org role: an org admin may be a viewer of someone's canvas.
 */
export type WorkspaceRole = 'owner' | 'editor' | 'viewer'
export const WORKSPACE_ROLES: readonly WorkspaceRole[] = ['owner', 'editor', 'viewer']
export const parseWorkspaceRole = (v: unknown): WorkspaceRole | undefined =>
  typeof v === 'string' && (WORKSPACE_ROLES as readonly string[]).includes(v) ? v as WorkspaceRole : undefined

/**
 * M763. A workspace's room name on the collab server, in one place for main
 * (presence-wiring.ts) and the server (server/collab/auth.ts).
 *
 *   tc:workspace:<share uuid>             a SHARED workspace: members only.
 *   tc:workspace:<owner uuid>:<local id>  an UNSHARED workspace's presence room.
 *
 * The owner is in the unshared name because local ids are NOT unique: every
 * install's first workspace is `w1` (DEFAULT_WORKSPACE_ID). Before M763 the
 * name was `tc:workspace:<local id>`, so two strangers with presence on met in
 * one `w1` room and read each other's roster. The server now admits the owner
 * and people who share an organization with them (observer mode), and refuses
 * the old unowned name.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const LOCAL_ID = /^[A-Za-z0-9_-]{1,64}$/
const ROOM_PREFIX = 'tc:workspace:'

export type WorkspaceRoom =
  | { kind: 'shared'; shareId: string }
  | { kind: 'own'; ownerId: string; workspaceId: string }

/**
 * The room for a workspace. A share id wins. `observing` is for a teammate's
 * Team row, which names a SHARED workspace by its share's uuid: only there is a
 * uuid-shaped workspace id read as a share. Our own local ids are never read
 * that way, so a local workspace whose id happens to look like a uuid keeps its
 * own presence room. Signed out (`ownerId` null), the name has no owner and the
 * server refuses it, which is right: presence needs an account anyway.
 */
export function workspaceRoomName(o: { shareId?: string | null; ownerId: string | null; workspaceId: string; observing?: boolean }): string {
  if (typeof o.shareId === 'string' && o.shareId !== '') return `${ROOM_PREFIX}${o.shareId}`
  if (o.observing === true && UUID.test(o.workspaceId)) return `${ROOM_PREFIX}${o.workspaceId}`
  return o.ownerId === null ? `${ROOM_PREFIX}${o.workspaceId}` : `${ROOM_PREFIX}${o.ownerId}:${o.workspaceId}`
}

/** The server's read of a room name, or null for any name this app does not mint. */
export function parseWorkspaceRoom(name: string): WorkspaceRoom | null {
  if (!name.startsWith(ROOM_PREFIX)) return null
  const rest = name.slice(ROOM_PREFIX.length)
  if (UUID.test(rest)) return { kind: 'shared', shareId: rest }
  const colon = rest.indexOf(':')
  if (colon < 0) return null
  const ownerId = rest.slice(0, colon), workspaceId = rest.slice(colon + 1)
  return UUID.test(ownerId) && LOCAL_ID.test(workspaceId) ? { kind: 'own', ownerId, workspaceId } : null
}

/** The four geometry fields, each its own key so two people's concurrent move and resize both survive. */
export const RECT_FIELDS = ['x', 'y', 'w', 'h'] as const
export type RectField = (typeof RECT_FIELDS)[number]

/**
 * One panel as the shared doc records it: geometry, the words a placeholder
 * shows, and whose it is. Everything else about a panel — command, cwd,
 * transcript — stays on the machine that runs it; a placeholder elsewhere is
 * inert (CLAUDE.md: what arrives from outside is inert until a person looks).
 */
export interface SharedPanel {
  id: string
  kind: string
  title: string
  /** The Supabase user id who created it — the colour, and the delete right. */
  owner: string
  /** The install that runs it. Not the user: one person on two Macs sees their other Mac's panels as placeholders. */
  host: string
  x: number
  y: number
  w: number
  h: number
  z: number
  /**
   * M392. A flowchart shape's record (form, words, style), on a `shape` panel
   * only. Its `text` was scrubbed on the owner's machine before it was
   * written, like `title` — and `title` is the label's first line
   * (`shapeSummary`), so a client that does not draw shapes still names it.
   */
  shape?: ShapeRecord
  /**
   * M392. The panel's outgoing diagram arrows (any kind may hold them). Each
   * `to` is a DOC KEY in the doc; main's view hands the renderer its own
   * panels' keys back as local ids (`panelToLocal`), like a group's members.
   * A connector whose target is not a live panel in the doc is dropped on read.
   */
  connectors?: Connector[]
}

/**
 * M392. The two content fields' caps, in UTF-16 code units of their JSON
 * (the unit SHARED_TEXT_MAX counts in). Far above anything the app writes —
 * a label is at most SHAPE_MAX_CHARS and a panel holds at most CONNECTORS_MAX
 * arrows — so a value past them is a hostile or broken writer: main does not
 * write it (and says so in its log), the server refuses it, a reader drops it.
 */
export const SHARED_SHAPE_MAX = 2 * 1024
export const SHARED_CONNECTORS_MAX = 16 * 1024
/** M392. The panel fields a `panel-content` op writes. */
export type PanelContentField = 'shape' | 'connectors'

export interface SharedGroup {
  id: string
  label: string
  colour: string
  panelIds: string[]
  collapsed?: boolean
}

/**
 * M375. A permission request an agent's OWNER routed to the team: the
 * multi-human approval queue (Arc 2), shaped after ACP's
 * `session/request_permission` — a tool, what it would do, and answers that
 * are allow-ONCE or reject-once. Nobody but the asking agent's owner grants a
 * standing allow for someone else's agent.
 *
 * It lives in the workspace doc (`canvas:asks`, canvas-doc.ts) so every
 * member sees it, and the collab server judges every write to it by the
 * AUTHENTICATED user (authorizeCanvasOp): an answer is written in its
 * answerer's own name only, and a viewer cannot write one at all. The
 * machine that runs the agent reads the answers and decides; nothing a
 * teammate writes reaches the agent's process except through that owner's
 * `answerPermission`, the one door.
 *
 * `summary` is SCRUBBED on the owner's machine before it is written (terminal
 * bytes leaving the panel for a server) and `scrubbed` says how many secrets
 * the scrub replaced.
 */
export interface SharedAsk {
  /** `<host>_<local id>`, like every doc key. */
  id: string
  /** The asking agent's panel, as a doc key. */
  panel: string
  /** The Supabase user id whose agent asks — the panel's owner. */
  owner: string
  tool: string
  summary: string
  scrubbed: number
  at: number
  /** How many DISTINCT people must allow it (M375's spend threshold makes it 2). */
  need: 1 | 2
  /** The agent's spend when it asked, when known — the reason `need` is 2. */
  spentUsd?: number
}
export type AskAnswer = 'allow' | 'deny'
/** How an ask ended. Written once, by its owner, and never again. */
export type AskOutcome = 'allowed' | 'denied' | 'withdrawn'
export const ASK_OUTCOMES: readonly AskOutcome[] = ['allowed', 'denied', 'withdrawn']
export const CANVAS_ASKS = 'canvas:asks'

/**
 * M581. A HANDOFF: the person responsible for an agent passes it to a
 * teammate — by name, or to anyone in the workspace — with a note. The agent
 * keeps running where it runs (a process does not move between Macs); what
 * moves is whose it is to watch, answer and review: its HOLDER. The panel's
 * owner is its first holder; each accepted handoff names the next one.
 *
 * `n` is the handoff's place in its panel's chain (1 for the first). The
 * server checks it against the handoffs already handed, so the chain is
 * ordered by the server's serial judgement and never by anyone's clock —
 * `at` is for display only.
 *
 * `note` is SCRUBBED on the writer's machine before it is written, and
 * `scrubbed` says how many secrets the scrub replaced (the asks' rule).
 */
export interface SharedHandoff {
  /** `<host>_<local id>`, like every doc key. */
  id: string
  /** The handed agent's panel, as a doc key. */
  panel: string
  /** The Supabase user id handing it: the panel's holder when it opened. */
  from: string
  /** Who may take it: one user id, or '' for anyone who may edit the workspace. */
  to: string
  note: string
  scrubbed: number
  at: number
  n: number
}
export type HandoffReply = 'accept' | 'decline'
export const CANVAS_HANDOFFS = 'canvas:handoffs'
/** A handoff note's cap, in UTF-16 code units: a paragraph a person reads, never a transcript. */
export const HANDOFF_NOTE_MAX = 600

/**
 * M581. The SHARED REVIEW QUEUE: an agent's result put in front of the team.
 * Posted by the agent's holder; any OTHER editor may say they are looking
 * (`claim`) and give one verdict in their own name; the poster closes it.
 * The author never reviews their own result — the point is a second pair of
 * eyes. `title` and `summary` are scrubbed before they leave the poster's
 * machine; nothing else about the work (its diff, its transcript) is sent.
 */
export interface SharedReview {
  id: string
  panel: string
  /** Who asks for the review: the panel's holder when it was posted. */
  owner: string
  title: string
  summary: string
  scrubbed: number
  at: number
}
export type ReviewVerdict = 'approve' | 'changes'
export type ReviewOutcome = 'approved' | 'changes' | 'withdrawn'
export const REVIEW_OUTCOMES: readonly ReviewOutcome[] = ['approved', 'changes', 'withdrawn']
export const CANVAS_REVIEWS = 'canvas:reviews'
/** A review's title and summary caps: a line and a short paragraph. */
export const REVIEW_TITLE_MAX = 160
export const REVIEW_SUMMARY_MAX = 600

export type CanvasOp =
  /** A move or resize: only the fields that changed. */
  | { kind: 'rect'; panelId: string; fields: Partial<Record<RectField | 'z', number>> }
  | { kind: 'create'; panel: SharedPanel }
  | { kind: 'retitle'; panelId: string; title: string }
  /** A TOMBSTONE, never a map delete — see canvas-doc.ts's header. */
  | { kind: 'delete'; panelId: string }
  | { kind: 'group-set'; group: SharedGroup }
  | { kind: 'group-delete'; groupId: string }
  /**
   * M392. A panel's diagram content rewritten after it was created: a shape's
   * record, or the arrows it holds. `value` is the field's JSON as the doc
   * stores it, or null when the field is removed (a panel with no arrows left).
   */
  | { kind: 'panel-content'; panelId: string; field: PanelContentField; value: string | null }
  /**
   * A shared file's text appearing in `canvas:files` (canvas-doc.ts), keyed by
   * its file panel's doc key. Written only by the machine that runs the panel
   * — it seeds the text from its own draft — so only the panel's owner.
   */
  | { kind: 'file-create'; fileKey: string }
  /** Any insert or delete in an existing shared file's Y.Text. */
  | { kind: 'text-edit'; fileKey: string }
  /** M375. A team ask opened by the asking agent's owner. */
  | { kind: 'ask-open'; ask: SharedAsk }
  /** M375. One person's answer, in their own name: `by` must be the writer. */
  | { kind: 'ask-answer'; askId: string; by: string; answer: AskAnswer }
  /** M375. The ask decided or withdrawn, by its owner, once. */
  | { kind: 'ask-close'; askId: string; outcome: AskOutcome }
  /** M581. A handoff opened by the panel's holder, in their own name. */
  | { kind: 'handoff-open'; handoff: SharedHandoff }
  /** M581. Taken or turned down, in the replier's own name, by the named person (or anyone, for an open offer). */
  | { kind: 'handoff-reply'; handoffId: string; by: string; reply: HandoffReply }
  /** M581. An offer nobody has taken yet, called back by the person who made it. */
  | { kind: 'handoff-withdraw'; handoffId: string }
  /** M581. A result put in the team's review queue by the panel's holder. */
  | { kind: 'review-open'; review: SharedReview }
  /** M581. "I'm looking at it", in the claimer's own name. */
  | { kind: 'review-claim'; reviewId: string; by: string }
  /** M581. One reviewer's verdict, in their own name, once. */
  | { kind: 'review-verdict'; reviewId: string; by: string; verdict: ReviewVerdict }
  /** M581. Closed by the person who posted it, once. */
  | { kind: 'review-close'; reviewId: string; outcome: ReviewOutcome }
  /** Server-side only: the Team view's snapshot key in the `team` map. */
  | { kind: 'team-snapshot'; key: string }
  /** Server-side only: anything an update does that none of the above names. Always refused. */
  | { kind: 'unknown'; detail: string }

export interface OpContext {
  /** Who is acting. */
  userId: string
  /** The target panel's owner as the doc stood BEFORE this op, or null when it names no live panel. */
  panelOwner: string | null
  /** The target panel is already a tombstone. */
  panelDeleted?: boolean
  /** For file-create / text-edit: the file's Y.Text already existed before this op. */
  fileExists?: boolean
  /** M375. For ask-answer / ask-close: the ask's owner before this op, or null when there is no such ask. */
  askOwner?: string | null
  /** M375. The ask was already closed before this op. */
  askClosed?: boolean
  /**
   * M581. For handoff-open / review-open: the target panel's HOLDER before
   * this op (its owner, or whoever took its last handoff), whether a handoff
   * of it is still open, and how many of its handoffs were handed.
   */
  panelHolder?: string | null
  panelHandoffOpen?: boolean
  panelHanded?: number
  /** M581. For handoff-reply / handoff-withdraw: the handoff as it stood, or null when there is none. */
  handoff?: { from: string; to: string; settled: boolean } | null
  /** M581. For review-claim / review-verdict / review-close: the review as it stood, or null when there is none. */
  review?: { owner: string; closed: boolean; decision?: 'open' | 'approved' | 'changes' } | null
}

export type Verdict = { ok: true } | { ok: false; reason: string }

const refuse = (reason: string): Verdict => ({ ok: false, reason })
const OK: Verdict = { ok: true }

/**
 * The role table. `null` role is a doc with no share row — the legacy
 * `tc:workspace:<owner>:<local id>` presence room — where only a person's OWN Team
 * view snapshot may be written and the canvas maps are nobody's.
 *
 *              rect  create  retitle  delete        groups  own snapshot
 *   owner       yes   yes     own      any           yes     yes
 *   editor      yes   yes     own      own           yes     yes
 *   viewer      -     -       -        -             -       -
 *   (no share)  -     -       -        -             -       yes
 *
 *              file-create   text-edit   panel-content (M392)
 *   owner       own panel     yes         own panel
 *   editor      own panel     yes         own panel
 *   viewer      -             -           -
 *   (no share)  -             -           -
 *
 *              ask-open      ask-answer        ask-close (M375)
 *   owner       own agent     own name, open    own ask, once
 *   editor      own agent     own name, open    own ask, once
 *   viewer      -             -                 -
 *   (no share)  -             -                 -
 *
 *              handoff-open        handoff-reply             handoff-withdraw (M581)
 *   owner       as its holder       own name, named or open   own, untaken
 *   editor      as its holder       own name, named or open   own, untaken
 *   viewer      -                   -                         -
 *
 *              review-open    review-claim / -verdict     review-close (M581)
 *   owner       as holder      own name, not the poster    own, once
 *   editor      as holder      own name, not the poster    own, once
 *   viewer      -              -                           -
 *
 * Moving someone else's panel is allowed to an editor: arranging the shared
 * canvas IS the point of editing it. Deleting it is not — a tombstone is
 * permanent for everyone — and retitling it is not, because the title is
 * written by the machine that runs the panel and a second author would fight
 * it on every save. A shape's record and a panel's arrows (panel-content)
 * are the same rule for the same reason: the owner's layout is their source,
 * diffLocal rewrites them from it on every save, and a teammate's edit would
 * be undone a frame later — so a teammate may move a shape, never reword it.
 */
export function authorizeCanvasOp(role: WorkspaceRole | null, op: CanvasOp, ctx: OpContext): Verdict {
  if (op.kind === 'unknown') return refuse(`unrecognised change: ${op.detail}`)
  if (op.kind === 'team-snapshot') {
    return op.key === `snapshot:${ctx.userId}` ? OK : refuse('a People view snapshot may only be written by the person it shows')
  }
  if (role === null) return refuse('this workspace is not shared, so its canvas is not written to the room')
  if (role === 'viewer') return refuse('you are a viewer of this workspace')
  switch (op.kind) {
    case 'rect':
      if (ctx.panelOwner === null) return refuse(`panel ${op.panelId} is not on the shared canvas`)
      return OK
    case 'create':
      if (op.panel.owner !== ctx.userId) return refuse('a panel is created in its creator\'s name only')
      if (ctx.panelOwner !== null || ctx.panelDeleted === true) return refuse(`panel ${op.panel.id} already exists`)
      return OK
    case 'retitle':
      if (ctx.panelOwner === null) return refuse(`panel ${op.panelId} is not on the shared canvas`)
      return ctx.panelOwner === ctx.userId ? OK : refuse('only the person whose panel it is renames it')
    case 'delete':
      if (ctx.panelOwner === null) return ctx.panelDeleted === true ? OK : refuse(`panel ${op.panelId} is not on the shared canvas`)
      if (role === 'owner' || ctx.panelOwner === ctx.userId) return OK
      return refuse('an editor removes only their own panels; ask the workspace owner')
    case 'group-set':
    case 'group-delete':
      return OK
    // A file's text is seeded by the machine that has the file, so creating
    // it is the panel owner's; typing into it is anyone who may edit the
    // canvas. The file on DISK stays the owner's alone: a peer's edit lands
    // in the owner's draft as unsaved text, and only the owner saves it
    // (CLAUDE.md: what arrives from outside is inert until a person looks).
    case 'file-create':
      if (ctx.panelOwner === null) return refuse(`panel ${op.fileKey} is not on the shared canvas`)
      if (ctx.panelOwner !== ctx.userId) return refuse('a file is shared by the person whose panel it is')
      if (ctx.fileExists === true) return refuse(`file ${op.fileKey} is already shared`)
      return OK
    case 'text-edit':
      if (ctx.panelOwner === null) return refuse(`panel ${op.fileKey} is not on the shared canvas`)
      if (ctx.fileExists !== true) return refuse(`file ${op.fileKey} is not shared`)
      return OK
    // M392. The retitle rule (the header above): the machine that runs a
    // panel writes its content, and nobody else does.
    case 'panel-content':
      if (ctx.panelOwner === null) return refuse(`panel ${op.panelId} is not on the shared canvas`)
      return ctx.panelOwner === ctx.userId ? OK : refuse(`only the person whose panel it is changes its ${op.field === 'shape' ? 'shape' : 'arrows'}`)
    // M375. The team queue. Opened for your OWN agent only, answered in your
    // OWN name only, closed by the person whose agent asked — the server's
    // copy of these three is what a modified client cannot get around.
    case 'ask-open':
      if (op.ask.owner !== ctx.userId) return refuse('an ask is opened in its asker\'s name only')
      if (ctx.panelOwner !== ctx.userId) return refuse('an ask is opened for your own agent only')
      if (ctx.askOwner !== undefined && ctx.askOwner !== null) return refuse(`ask ${op.ask.id} already exists`)
      return OK
    case 'ask-answer':
      if (ctx.askOwner === undefined || ctx.askOwner === null) return refuse(`no ask is called ${op.askId}`)
      if (ctx.askClosed === true) return refuse('that ask is already decided')
      return op.by === ctx.userId ? OK : refuse('an answer is given in its answerer\'s own name only')
    case 'ask-close':
      if (ctx.askOwner === undefined || ctx.askOwner === null) return refuse(`no ask is called ${op.askId}`)
      if (ctx.askOwner !== ctx.userId) return refuse('only the person whose agent asked closes the ask')
      return ctx.askClosed === true ? refuse('that ask is already decided') : OK
    // M581. A handoff is made by whoever holds the agent NOW — its holder —
    // one at a time, in order; taken or declined only by the person it names
    // (anyone but its maker, for an open offer); withdrawn only by its maker
    // and only while nobody has taken it.
    case 'handoff-open': {
      const h = op.handoff
      if (h.from !== ctx.userId) return refuse('a handoff is made in its maker\'s name only')
      if (ctx.panelOwner === null) return refuse(`panel ${h.panel} is not on the shared canvas`)
      if (ctx.panelHolder !== ctx.userId) return refuse('only the person who holds an agent now hands it on')
      if (ctx.panelHandoffOpen === true) return refuse('that agent already has a handoff waiting')
      if (h.n !== (ctx.panelHanded ?? 0) + 1) return refuse(`that agent's next handoff is number ${(ctx.panelHanded ?? 0) + 1}`)
      if (h.to === h.from) return refuse('a handoff goes to someone else')
      if (h.note.length > HANDOFF_NOTE_MAX) return refuse('that note is longer than a handoff carries')
      return OK
    }
    case 'handoff-reply': {
      const h = ctx.handoff
      if (h === undefined || h === null) return refuse(`no handoff is called ${op.handoffId}`)
      if (h.settled) return refuse('that handoff is already settled')
      if (op.by !== ctx.userId) return refuse('a handoff is taken in the taker\'s own name only')
      if (op.by === h.from) return refuse('a handoff is not taken by the person who made it')
      if (h.to !== '' && h.to !== op.by) return refuse('that handoff is for someone else')
      return OK
    }
    case 'handoff-withdraw': {
      const h = ctx.handoff
      if (h === undefined || h === null) return refuse(`no handoff is called ${op.handoffId}`)
      if (h.from !== ctx.userId) return refuse('only the person who made a handoff withdraws it')
      return h.settled ? refuse('that handoff is already settled') : OK
    }
    case 'review-open': {
      const r = op.review
      if (r.owner !== ctx.userId) return refuse('a review is asked for in the asker\'s name only')
      if (ctx.panelOwner === null) return refuse(`panel ${r.panel} is not on the shared canvas`)
      if (ctx.panelHolder !== ctx.userId) return refuse('only the person who holds an agent now asks for its review')
      if (ctx.review !== undefined && ctx.review !== null) return refuse(`review ${r.id} already exists`)
      if (r.title.length > REVIEW_TITLE_MAX || r.summary.length > REVIEW_SUMMARY_MAX) return refuse('that review is longer than the queue carries')
      return OK
    }
    case 'review-claim':
    case 'review-verdict': {
      const r = ctx.review
      if (r === undefined || r === null) return refuse(`no review is called ${op.reviewId}`)
      if (r.closed) return refuse('that review is already closed')
      if (op.by !== ctx.userId) return refuse('a review is given in the reviewer\'s own name only')
      return op.by === r.owner ? refuse('nobody reviews their own result') : OK
    }
    case 'review-close': {
      const r = ctx.review
      if (r === undefined || r === null) return refuse(`no review is called ${op.reviewId}`)
      if (r.owner !== ctx.userId) return refuse('only the person who asked for a review closes it')
      if (r.closed) return refuse('that review is already closed')
      // The poster withdraws, or records what the reviewers decided — never
      // their own verdict on their own result.
      if (op.outcome !== 'withdrawn' && op.outcome !== r.decision) return refuse(r.decision === 'open' ? 'nobody has judged that review yet' : `the reviewers decided ${r.decision}`)
      return OK
    }
  }
}

/**
 * The doc's root map of shared file texts (canvas-doc.ts). Declared here, not
 * there, because the renderer's replica needs the name and must not import
 * canvas-doc.
 */
export const CANVAS_FILES = 'canvas:files'

/** A shared file's text, in UTF-16 code units — past this an update is refused (canvas-doc.ts inspectUpdate). */
export const SHARED_TEXT_MAX = 1_000_000

/** `text:open`'s answer: this install's host id (a local panel's file key is `<host>_<panelId>`), the doc's state, and the role. Null when the workspace has no bound shared doc. */
export interface SharedTextOpen { host: string; state: Uint8Array; role: WorkspaceRole | null }

/**
 * `text:remote`: a doc update the renderer's replica has not seen, or `reset`
 * — the room closed or reopened, so the replica is discarded and re-opened.
 */
export type SharedTextPush =
  | { workspaceId: string; kind: 'update'; update: Uint8Array }
  | { workspaceId: string; kind: 'reset' }

/** Whether a role may start a move/resize gesture at all — the renderer's early answer, before any op exists. */
export const canArrange = (role: WorkspaceRole | null): boolean => role === 'owner' || role === 'editor'

/**
 * What main pushes to the renderer for the ACTIVE workspace while it is shared
 * (`canvas:shared`). `seq` counts remote changes; the renderer echoes the last
 * one it applied on every layout:save (`sharedAck`), which is how main tells a
 * stale save from a local edit.
 */
export interface CanvasSharedView {
  shareId: string
  role: WorkspaceRole | null
  seq: number
  /** Doc geometry for panels hosted HERE whose rect a peer changed since the renderer's ack. */
  rects: Array<{ id: string; x: number; y: number; w: number; h: number; z: number }>
  /** Live panels hosted elsewhere — drawn as inert placeholders. */
  placeholders: SharedPanel[]
  /** The placeholders whose file text is shared (canvas:files): their draft opens here, bound live. */
  files: string[]
  /** Present when a peer changed the groups since the renderer's ack: the whole live list, to replace the local one. */
  groups?: SharedGroup[]
}

/** layout:save's second argument while shared. */
export interface SharedSaveMeta { sharedAck: number }

const ID = /^[A-Za-z0-9_-]{1,128}$/

/**
 * `canvas:op`'s body. The renderer may send only the two gesture ops — a
 * rect and a placeholder's removal; everything else reaches the doc through
 * layout:save's diff, where main builds the op itself. Undefined refuses.
 */
export function parseRendererOp(raw: unknown): Extract<CanvasOp, { kind: 'rect' | 'delete' }> | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const r = raw as Record<string, unknown>
  const panelId = r['panelId']
  if (typeof panelId !== 'string' || !ID.test(panelId)) return undefined
  if (r['kind'] === 'delete') return { kind: 'delete', panelId }
  if (r['kind'] !== 'rect' || typeof r['fields'] !== 'object' || r['fields'] === null) return undefined
  const fields: Partial<Record<RectField | 'z', number>> = {}
  for (const [k, v] of Object.entries(r['fields'] as Record<string, unknown>)) {
    if (!((RECT_FIELDS as readonly string[]).includes(k) || k === 'z')) return undefined
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined
    fields[k as RectField] = v
  }
  return Object.keys(fields).length === 0 ? undefined : { kind: 'rect', panelId, fields }
}
