/**
 * M99. THE BACKEND REGISTRY — one row per headless CLI, and the ONE table
 * every consumer reads. M90 landed the second backend as a set of
 * is-it-codex switches spread over the manager, the composer, the panel
 * chrome, the palette row, the copy sites and main's create; each was
 * correct, and each was a place a third backend would have to be threaded
 * through by hand, with `tsc` saying nothing about the one that was missed
 * (a boolean on a switch defaults to claude's behaviour, silently).
 *
 * A capability here is a FACT about the CLI, measured (M71's and M90's
 * recorded streams), never a preference: `interrupts` is whether the CLI has
 * an interrupt door at all, `asksPermission` whether its stream carries a
 * permission request the host answers, `oneProcessPerTurn` whether the prompt
 * is an argument (so the process exits when the turn does), `closeStdin`
 * whether an open pipe blocks it, `adoptsThreadId` whether the CLI mints the
 * conversation id (so the first stream is where the session learns what a
 * resume must name). Every named reason lives beside the capability it
 * explains, so a control disabled by the capability names the fix in the
 * vendor's own words.
 *
 * `verify:agent-session registry.1` greps `src/` and fails the build if any
 * file but the layout parser compares `backend` to a literal member: the
 * parser needs the literal (absent-vs-malformed), nothing else does.
 * `registry.2` pins the rows' shape and that `AGENT_CAPABILITIES.headless`
 * is derived from here rather than written twice.
 *
 * Pure: no `electron`, no `node:fs`, no import of a value from `cost.ts`
 * (cost.ts imports THIS, for `headless`; a value the other way is a cycle
 * esbuild resolves to `undefined` at module scope, with no error).
 */

import type { AgentOptions } from './cost'

/** M90. Which headless CLI answers. Absent on a record is claude — every pre-M90 file. */
export type AgentBackend = 'claude' | 'codex' | 'copilot' | 'acp' | 'codex-app' | 'gemini' | 'opencode' | 'acp-custom'

/** Registry order — the spawn sheet's row order, and the union's, so a new backend is one row here. */
export const BACKEND_IDS: readonly AgentBackend[] = ['claude', 'codex', 'copilot', 'acp', 'codex-app', 'gemini', 'opencode', 'acp-custom']

/** What an absent `backend` means, named once: every pre-M90 record. */
export const DEFAULT_BACKEND: AgentBackend = 'claude'

export interface BackendDef {
  id: AgentBackend
  /** The word the chrome, the sheet's row and every sentence use. */
  label: string
  /** The binary main probes for on the login PATH. */
  binary: string
  /**
   * M700 (Strip bay). The shape a strip draws for this agent: the kind is a
   * shape so state stays the only colour. Absent: the generic triangle.
   */
  mark?: 'claude' | 'codex'
  /** Whether a later spawn can name an earlier conversation (`--resume` / `exec resume`). */
  resumes: boolean
  /** Whether the CLI has an interrupt door. False means the only stop is a kill, named as such. */
  interrupts: boolean
  /** Whether a message can carry an image block. */
  images: boolean
  /** Whether the CLI reports a dollar figure of its own. False means no cost is ever claimed. */
  reportsCost: boolean
  /** Whether the stream carries permission requests the host answers. False means its own policy decides. */
  asksPermission: boolean
  /**
   * M145 (backlog #13's per-CLI constraint). Whether this CLI reads an image
   * PATH typed into its input, as a sentence — a path is pasted regardless
   * (harmless in any terminal); this is what the inspector says about it.
   */
  pastesImagePath: string
  /** Whether a chat can continue in a terminal (`claude --resume`). */
  terminalDoor: boolean
  /** The prompt is an ARGUMENT: one process per turn, exiting when the turn does. */
  oneProcessPerTurn: boolean
  /** An open stdin blocks the process — close it at spawn. */
  closeStdin: boolean
  /** The CLI mints the conversation id; the first stream is where the session learns it. */
  adoptsThreadId: boolean
  /** M118. The CLI has a flag for an appended system prompt. False means a supervisor, a routine or a dispatched lane would silently not be one — the three doors refuse by name. */
  appendsPrompt: boolean
  /** M119. The process speaks a handshake before its first prompt (ACP's initialize → session/new); the manager holds the first send until it answers. */
  handshake: boolean
  /**
   * M533 (G3). Its permission requests name Claude Code's own tools — `Read`,
   * `Grep`, `Glob`, `LS`, `NotebookRead` — with Claude's input keys, so ⌘⌥Y
   * can tell a read from anything else. A row whose tools are named by
   * another vocabulary (ACP kinds, a vendor's own) is never batched.
   */
  batchesReads: boolean
  /**
   * M557 (lane K). A fork from an earlier turn can carry the conversation:
   * the CLI's own transcript is a file main can cut at a prompt and resume
   * under a new id (main/turn-forks.ts). False forks the files only, and the
   * fork says so.
   */
  forksTurns: boolean
  /**
   * M847 (AG4). The one real turn this row still owes against the real CLI,
   * as a sentence; absent once someone has watched it. A row with one is
   * OPT-IN: offered only with the `labs.agents` switch on (`backendOffered`),
   * and the guide's support table does not count it as a chat panel
   * (`agent-support.ts`), so nothing promises a door nobody has seen open.
   */
  owed?: string
  /**
   * M847. The binary is not a fixed name: it is the `agents.acpCommand`
   * setting, read when the chat spawns (`main/bootstrap/agent-runtime.ts`).
   * `binary` is then only the words a sentence uses for it.
   */
  commandFromSetting?: true
  /**
   * M848 (AG5). Where main reads this row's tokens after each turn, when the
   * stream's own figure is not the one to trust. `codex-rollout`: the session
   * file codex writes for every thread (`CODEX_HOME/sessions/.../rollout-*-
   * <thread id>.jsonl`, read by `shared/codex-session-file.ts`), one record per
   * model call with its model, so the turn can be priced per model. Absent:
   * the stream's usage is all there is.
   */
  sessionFile?: 'codex-rollout'
  /** M120. The tool-denying argv for a chat with no folder. Absent means the row DECLINES chat mode by name (`reasons.noSandbox`). */
  sandboxArgs?: readonly string[]
  /**
   * M1250. Whether the app can tell this CLI which model to use. The ACP rows
   * say no: no argument for it has been measured, and a model that was chosen
   * and never reached the CLI would be shown as if it had.
   */
  takesModel: boolean
  /**
   * M1250. What a conversation in a lane needs so that it can work there at
   * all. `codex exec` starts read-only, measured with 0.180.0. In this sandbox
   * it writes in the lane, asks nobody, and has no network unless the person's
   * own codex settings give it one.
   */
  laneOptions?: AgentOptions
  /** M120. A closed list of model names where the CLI has one; absent means free text. */
  models?: readonly string[]
  reasons: {
    /** The CLI was not found on the login PATH. */
    noCli: string
    /** Shown on a disabled Interrupt. */
    noInterrupt: string
    /** Shown when a message would carry an image. */
    noImages: string
    /** Shown on the disabled terminal door. */
    noTerminal: string
    /** Shown where a permission grant would go. */
    noPermissions: string
    /** M118. Shown on the supervisor row, the routine mint and the dispatch verb when the row cannot carry a prompt. */
    noPrompt: string
    /** M120. Shown on the `New chat (no folder)` door for a row with no read-only mode. */
    noSandbox: string
  }
}

/**
 * The rows. The sentences are M90's own, moved here unchanged — several
 * checks regex them, and `shared/agent-session.ts` keeps the old exported
 * names as aliases of these so no caller had to change.
 */
export const BACKENDS: Readonly<Record<AgentBackend, BackendDef>> = {
  claude: {
    id: 'claude',
    label: 'claude',
    binary: 'claude',
    mark: 'claude',
    resumes: true,
    interrupts: true,
    images: true,
    reportsCost: true,
    asksPermission: true,
    pastesImagePath: 'reads an image path in its input',
    terminalDoor: true,
    oneProcessPerTurn: false,
    closeStdin: false,
    adoptsThreadId: false,
    appendsPrompt: true,
    handshake: false,
    batchesReads: true,
    forksTurns: true,
    // Plan mode: read-only, no edits, no shell writes — the one flag that makes a chat with no folder safe.
    sandboxArgs: ['--permission-mode', 'plan'],
    takesModel: true,
    reasons: {
      noCli: 'claude was not found on the login PATH; install it, or check the environment report',
      noInterrupt: 'nothing is answering, so there is no turn to interrupt',
      noImages: 'claude takes images, but this message could not be decoded',
      noTerminal: 'a claude chat continues in a terminal as claude --resume',
      noPermissions: 'claude asks before a tool runs, and a grant answers that question for the session',
      noPrompt: 'claude takes an appended prompt',
      noSandbox: 'claude has plan mode'
    }
  },
  codex: {
    id: 'codex',
    label: 'codex',
    binary: 'codex',
    mark: 'codex',
    sessionFile: 'codex-rollout',
    resumes: true,
    interrupts: false,
    images: false,
    reportsCost: false,
    asksPermission: false,
    pastesImagePath: 'reads an image path in its input',
    terminalDoor: false,
    oneProcessPerTurn: true,
    closeStdin: true,
    adoptsThreadId: true,
    appendsPrompt: false,
    handshake: false,
    batchesReads: false,
    forksTurns: false,
    sandboxArgs: ['--sandbox', 'read-only'],
    takesModel: true,
    laneOptions: { sandbox: 'workspace-write', approvalPolicy: 'never' },
    reasons: {
      noCli: 'codex was not found on the login PATH; install it, or check the environment report',
      noInterrupt: 'codex has no interrupt; close the panel to stop it',
      noImages: 'codex takes no images here; reference a file by its path instead',
      noTerminal: 'a codex chat continues only here, and the terminal door is claude --resume',
      noPermissions: 'codex asks no permission here; its sandbox policy decides',
      noPrompt: 'codex takes no appended prompt, so a supervisor, a routine or a dispatched lane would silently not be one',
      noSandbox: 'codex has a read-only sandbox'
    }
  },
  // M118. Measured 2026-09-06 against GitHub Copilot CLI 1.0.83
  // (`scripts/fixtures/agent-session/copilot/*.jsonl`): one process per turn
  // with the prompt as `-p`; the stream states NO session id (`parentId`
  // chains the previous event), so the HOST pins one with `--session-id` and
  // resumes with `--resume=` — claude's shape behind codex's process model.
  // `--allow-all-tools` is "required for non-interactive mode", so no
  // permission ever reaches the host. Usage is credits, never dollars.
  // M725 (checked against `copilot --help`, 1.0.123): images go as files,
  // `--attachment <path>` per image, written by the manager for the turn
  // (`main/attachments.ts`). The model list is free text now: the CLI has no
  // list command, and a pinned list hid every model shipped after M118.
  copilot: {
    id: 'copilot',
    label: 'copilot',
    binary: 'copilot',
    resumes: true,
    interrupts: false,
    images: true,
    reportsCost: false,
    asksPermission: false,
    pastesImagePath: 'unmeasured: a pasted path is plain text to it until someone checks',
    terminalDoor: false,
    oneProcessPerTurn: true,
    closeStdin: true,
    adoptsThreadId: false,
    appendsPrompt: false,
    handshake: false,
    batchesReads: false,
    forksTurns: false,
    // Denial rules outrank --allow-all-tools (`copilot help permissions`).
    sandboxArgs: ['--deny-tool', 'shell', '--deny-tool', 'write'],
    takesModel: true,
    reasons: {
      noCli: 'copilot was not found on the login PATH; install it, or check the environment report',
      noInterrupt: 'copilot has no interrupt; close the panel to stop it',
      noImages: 'copilot takes images as files here; this one could not be written for it',
      noTerminal: 'a copilot chat continues only here, and the terminal door is claude --resume',
      noPermissions: 'copilot asks no permission here; every tool runs on its own policy (--allow-all-tools is required headless)',
      noPrompt: 'copilot takes no appended prompt, so a supervisor, a routine or a dispatched lane would silently not be one',
      noSandbox: 'copilot can deny its shell and write tools'
    }
  },
  // M119. Measured 2026-09-06 against `copilot --acp`
  // (`scripts/fixtures/agent-session/acp/*.log`): a RESIDENT process speaking
  // JSON-RPC over stdio; `session/new` mints the id (adopted), `session/load`
  // resumes (`loadSession: true` in initialize's answer), `session/cancel`
  // interrupts, `session/request_permission` asks with allow_once /
  // allow_always / reject_once — the first row whose vendor has M98's grant
  // word. The row is the static promise; the handshake's answer is the
  // measured fact and outranks it (`negotiated` on the snapshot).
  acp: {
    id: 'acp',
    label: 'copilot (acp)',
    binary: 'copilot',
    resumes: true,
    interrupts: true,
    images: true,
    reportsCost: false,
    asksPermission: true,
    pastesImagePath: 'unmeasured: the ACP door has no image-path measurement yet',
    terminalDoor: false,
    oneProcessPerTurn: false,
    closeStdin: false,
    adoptsThreadId: true,
    appendsPrompt: false,
    handshake: true,
    batchesReads: false,
    forksTurns: false,
    takesModel: false,
    reasons: {
      noCli: 'copilot was not found on the login PATH; install it, or check the environment report',
      noInterrupt: 'nothing is answering, so there is no turn to cancel',
      noImages: 'copilot (acp) takes images, but this message could not be decoded',
      noTerminal: 'a copilot (acp) chat continues only here, and the terminal door is claude --resume',
      noPermissions: 'copilot (acp) asks before a command runs, and a grant answers allow_always for the session',
      noPrompt: 'copilot (acp) takes no appended prompt, so a supervisor, a routine or a dispatched lane would silently not be one',
      noSandbox: 'copilot (acp) has no read-only mode to run a chat with no folder in; use the copilot row instead'
    }
  },
  // M722. `codex app-server`: codex's own JSON-RPC door, a RESIDENT process
  // (shared/codex-app-transcript.ts). Opt-in beside the `codex` row, which
  // stays the default for a codex chat: everything `exec` lacks is here —
  // `turn/interrupt`, approval requests answered accept / acceptForSession /
  // decline, `developerInstructions` for an appended prompt, a read-only
  // sandbox chosen per thread. `thread/start` mints the id (adopted) and
  // `thread/resume` names it. Images ride `turn/start` as data URLs but were
  // never measured, so the row says no until someone does.
  'codex-app': {
    id: 'codex-app',
    label: 'codex (app server)',
    binary: 'codex',
    mark: 'codex',
    sessionFile: 'codex-rollout',
    resumes: true,
    interrupts: true,
    images: false,
    reportsCost: false,
    asksPermission: true,
    pastesImagePath: 'reads an image path in its input',
    terminalDoor: false,
    oneProcessPerTurn: false,
    closeStdin: false,
    adoptsThreadId: true,
    appendsPrompt: true,
    handshake: true,
    batchesReads: false,
    forksTurns: false,
    // Empty on purpose: the read-only sandbox is a thread/start PARAMETER
    // (`sandbox: 'read-only'`), not argv. Present means chat mode is offered.
    sandboxArgs: [],
    takesModel: true,
    reasons: {
      noCli: 'codex was not found on the login PATH; install it, or check the environment report',
      noInterrupt: 'nothing is answering, so there is no turn to interrupt',
      noImages: 'codex (app server) takes no images here yet; reference a file by its path instead',
      noTerminal: 'a codex (app server) chat continues only here; the terminal door is claude --resume',
      noPermissions: 'codex (app server) asks before a command or an edit runs; a grant answers acceptForSession',
      noPrompt: 'codex (app server) takes an appended prompt as developer instructions',
      noSandbox: 'codex (app server) has a read-only sandbox'
    }
  },
  // M847 (AG4). Three more ACP agents on M119's codec. Each was RECORDED in the
  // cloud on 2026-12-10 against the real CLI with only the model scripted
  // (`scripts/fixtures/agent-session/acp-more/`): initialize, session/new,
  // a prompt, a permission request, session/load. What that proves and what
  // it does not is the `owed` sentence: a real model turn, signed in.
  // `gemini --acp` (Gemini CLI 0.73.0): loadSession and images in its
  // initialize answer, permission options `proceed_always` / `proceed_once` /
  // `cancel` (so options are chosen by KIND, acp-transcript.ts), and
  // session/new answering -32000 when no sign-in exists. Its plan mode is a
  // session MODE (session/set_mode), not argv, so no chat without a folder.
  gemini: {
    id: 'gemini',
    label: 'gemini',
    binary: 'gemini',
    resumes: true,
    interrupts: true,
    images: true,
    reportsCost: false,
    asksPermission: true,
    pastesImagePath: 'unmeasured: the ACP door has no image-path measurement yet',
    terminalDoor: false,
    oneProcessPerTurn: false,
    closeStdin: false,
    adoptsThreadId: true,
    appendsPrompt: false,
    handshake: true,
    batchesReads: false,
    forksTurns: false,
    owed: 'one real turn with a signed-in Gemini CLI (the recordings scripted the model)',
    takesModel: false,
    reasons: {
      noCli: 'gemini was not found on the login PATH; install it, or check the environment report',
      noInterrupt: 'nothing is answering, so there is no turn to cancel',
      noImages: 'gemini takes images, but this message could not be decoded',
      noTerminal: 'a gemini chat continues only here; open Gemini CLI in a terminal panel for its own screen',
      noPermissions: 'gemini asks before a command runs, and a grant answers allow for this session',
      noPrompt: 'gemini takes no appended prompt here, so a supervisor, a routine or a dispatched lane would silently not be one',
      noSandbox: 'gemini has no read-only argv here (its plan mode is a session setting), so a chat needs a folder'
    }
  },
  // `opencode acp` (OpenCode 1.19.6): loadSession and images, options `once` /
  // `always` / `reject`, and session ids of its own shape (`ses_…`). With its
  // default config OpenCode asks nothing and runs every tool; a person who
  // sets `permission` to ask in opencode.json gets the requests here.
  opencode: {
    id: 'opencode',
    label: 'opencode',
    binary: 'opencode',
    resumes: true,
    interrupts: true,
    images: true,
    reportsCost: false,
    asksPermission: true,
    pastesImagePath: 'unmeasured: the ACP door has no image-path measurement yet',
    terminalDoor: false,
    oneProcessPerTurn: false,
    closeStdin: false,
    adoptsThreadId: true,
    appendsPrompt: false,
    handshake: true,
    batchesReads: false,
    forksTurns: false,
    owed: 'one real turn with a signed-in OpenCode (the recordings scripted the model)',
    takesModel: false,
    reasons: {
      noCli: 'opencode was not found on the login PATH; install it, or check the environment report',
      noInterrupt: 'nothing is answering, so there is no turn to cancel',
      noImages: 'opencode takes images, but this message could not be decoded',
      noTerminal: 'an opencode chat continues only here; open OpenCode in a terminal panel for its own screen',
      noPermissions: 'opencode asks only for the tools its own config sets to ask (permission in opencode.json); a grant answers always',
      noPrompt: 'opencode takes no appended prompt here, so a supervisor, a routine or a dispatched lane would silently not be one',
      noSandbox: 'opencode has no read-only argv, so a chat needs a folder'
    }
  },
  // Any other ACP agent: the person names the command (`agents.acpCommand`,
  // e.g. `my-agent --acp`) and the same codec speaks to it. Every fact below
  // is the PROTOCOL's promise, and the handshake's answer outranks it
  // (`negotiated`), exactly as for the measured rows.
  'acp-custom': {
    id: 'acp-custom',
    label: 'custom ACP agent',
    binary: 'the custom ACP command',
    resumes: true,
    interrupts: true,
    images: true,
    reportsCost: false,
    asksPermission: true,
    pastesImagePath: 'unmeasured: it is whatever agent the command starts',
    terminalDoor: false,
    oneProcessPerTurn: false,
    closeStdin: false,
    adoptsThreadId: true,
    appendsPrompt: false,
    handshake: true,
    batchesReads: false,
    forksTurns: false,
    commandFromSetting: true,
    owed: 'a turn against the agent the person names; nothing about it can be recorded ahead',
    takesModel: false,
    reasons: {
      noCli: 'no custom ACP command is set, or its program was not found on the login PATH; set one in Settings (Custom ACP agent command)',
      noInterrupt: 'nothing is answering, so there is no turn to cancel',
      noImages: 'this agent said in its handshake that it takes no images',
      noTerminal: 'a custom ACP chat continues only here',
      noPermissions: 'the agent asks before a tool runs when it chooses to; a grant answers its allow-always option',
      noPrompt: 'a custom ACP agent takes no appended prompt, so a supervisor, a routine or a dispatched lane would silently not be one',
      noSandbox: 'a custom ACP agent has no read-only mode the app knows, so a chat needs a folder'
    }
  }
}

/** The backend a spec or record names; absent is claude (every pre-M90 record). */
export function backendOf(spec: { backend?: AgentBackend }): AgentBackend {
  return spec.backend ?? DEFAULT_BACKEND
}

/**
 * M847. Whether a row is OFFERED: an opt-in row (one with `owed`) only when
 * the `labs.agents` switch is on. Not whether it is installed: that is the
 * caller's probe. Pure, so every surface that lists rows reads one rule.
 */
export function backendOffered(backend: AgentBackend, optInOn: boolean): boolean {
  return BACKENDS[backend].owed === undefined || optInOn
}

/**
 * The by-name copy sites' one rule for `backend`: absent stays absent, and
 * claude — the default — is never written, so a claude record never grows a
 * key (`verify:panels codex.1` reads the file). Every site that rebuilds a
 * `ChatSource` field-by-field spreads this rather than spelling the test.
 */
export function carryBackend(chat: { backend?: AgentBackend }): { backend?: AgentBackend } {
  const backend = chat.backend
  if (backend === undefined || backend === DEFAULT_BACKEND) return {}
  return { backend }
}
