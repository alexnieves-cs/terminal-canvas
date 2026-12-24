import type { AgentOptions } from '@shared/cost'
import { BACKENDS, type AgentBackend } from '@shared/agent-backends'
import { parseStreamChunk, type OutgoingImage, type PermissionAnswer, type TranscriptEvent } from '@shared/transcript'
import { codexArgs, parseCodexChunk } from '@shared/codex-transcript'
import { copilotArgs, parseCopilotChunk } from '@shared/copilot-transcript'
import {
  acpCancel,
  acpInitialize,
  acpOptionFor,
  acpPermissionAnswer,
  acpPrompt,
  acpSessionLoad,
  acpSessionNew,
  noteRequest,
  parseAcpChunk,
  readAcpCarry,
  writeAcpCarry,
  type AcpMethod
} from '@shared/acp-transcript'
import {
  CODEX_APP_INITIALIZED,
  codexAppApprovalAnswer,
  codexAppDecision,
  codexAppInitialize,
  codexAppThreadResume,
  codexAppThreadStart,
  codexAppTurnInterrupt,
  codexAppTurnStart,
  noteCodexAppRequest,
  parseCodexAppChunk,
  readCodexAppCarry,
  writeCodexAppCarry,
  type CodexAppMethod
} from '@shared/codex-app-transcript'
import { headlessArgs } from './agent-session-args'

/**
 * M99. The PROCESS half of the registry: each backend's argv builder and
 * line parser, keyed by id so the manager spawns and reads through one
 * lookup rather than a switch. It lives in main (not beside `BACKENDS`)
 * because the claude builder does — `agent-session-args.ts` is main's, and
 * `shared` never imports from `main`.
 *
 * `args` takes ONE input shape for every backend and each builder reads the
 * fields it has a flag for: claude ignores `text` (the message goes on
 * stdin) and `cwd` (the spawn's), codex ignores `appendSystemPrompt` (no
 * flag — a codex supervisor would silently not be one, which is why the
 * sheet never offers it). Plain node; bundled into `verify:agent-session`.
 *
 * M119. The surface grew the STDIN half as OPTIONAL members — `handshake`,
 * `openSession`, `encodeUser`, `encodeInterrupt`, `encodePermission`. The
 * manager PREFERS them when present and falls back to claude's stream-json
 * encoders (`shared/transcript.ts`) when absent, so claude and codex read
 * exactly as before and no consumer ever compares a backend's name
 * (`registry.1`). An adapter with a wire of its own carries its state in
 * the manager's `carry` string — reset on every spawn and every exit, so a
 * response to a dead process's request can never match a live one.
 */

export interface BackendArgsInput {
  cwd: string
  /** The turn's prompt — an ARGUMENT for a one-process-per-turn backend, unused otherwise. */
  text: string
  /** Name an earlier conversation rather than starting one. */
  resume: boolean
  sessionId: string
  agentOptions?: AgentOptions
  appendSystemPrompt?: string
  /** M1201. Where its browser puts pictures. Read by claude's row only: the others are not told they have one. */
  browserDir?: string
  /** M120. A chat with no place: the row's `sandboxArgs` are appended (codex, whose resume has no such flag, is told in its options). */
  sandbox?: true
  /** M725. The turn's images as files, for a row that takes them by path (copilot's `--attachment`). */
  attachments?: readonly string[]
}

/** M118. What a parser may be TOLD: the id the host pinned, for a stream that never states its own (copilot). claude's and codex's parsers ignore it. */
export interface ParseContext {
  sessionId: string
  /** M1250. Which process of this conversation is talking, for a CLI that counts its items from 0 in each (codex). */
  run?: string
}

/**
 * M119. What the stdin encoders read and MUTATE: the manager hands its own
 * session object (structurally), and an adapter with a wire of its own
 * records what it asked in `carry` so its parser can read the answer.
 */
export interface AdapterSession {
  sessionId: string
  cwd: string
  carry: string
  /** M722. Read by a wire that opens its conversation with a REQUEST (codex app-server's thread/start), where claude takes argv. */
  agentOptions?: AgentOptions
  appendSystemPrompt?: string
  sandbox?: boolean
}

export interface BackendAdapter {
  args(input: BackendArgsInput): string[]
  parseChunk(chunk: string, carry: string, ctx: ParseContext): { events: TranscriptEvent[]; carry: string }
  /** The line to write at spawn, before anything else; the manager holds the first prompt until the session opens. */
  handshake?(session: AdapterSession): string
  /** The line that opens (or, with `resume`, loads) the session once the handshake has answered. */
  openSession?(session: AdapterSession, resume: boolean): string
  encodeUser?(session: AdapterSession, text: string, images: readonly OutgoingImage[]): string
  /** Undefined when the wire has no interrupt door — the row's `interrupts` already said so. */
  encodeInterrupt?(session: AdapterSession, requestId: string): string
  /** `grant` is M98's session grant: the vendor may have a word for it (ACP's `allow_always`). */
  encodePermission?(session: AdapterSession, requestId: string, input: Record<string, unknown>, answer: PermissionAnswer, grant: boolean): string
}

/**
 * The ACP encoders' one bookkeeping step: mint the next id, write the request
 * into the carry's pending map, return the line. Every request the manager
 * writes goes through here, so the parser can read its answer by method.
 */
function acpRequest(session: AdapterSession, method: AcpMethod, line: (id: number) => string, sessionId?: string): string {
  const { rest, state } = readAcpCarry(session.carry)
  const id = state.nextId
  session.carry = writeAcpCarry(rest, noteRequest(state, id, method, sessionId))
  return line(id)
}

/**
 * M847. ONE ACP adapter, four rows: copilot's, Gemini CLI's, OpenCode's and
 * the person's own command. Only the argv differs; the codec, the handshake,
 * the load, the cancel and the permission answer are the protocol's.
 * The permission answer is chosen by each option's KIND (`__optionKinds`),
 * because the ids are each agent's own (acp-transcript.ts, acpOptionFor).
 */
function acpAdapter(args: () => string[]): BackendAdapter {
  return {
    args,
    parseChunk: parseAcpChunk,
    handshake: (session) => acpRequest(session, 'initialize', (id) => acpInitialize(id)),
    openSession: (session, resume) => resume
      ? acpRequest(session, 'session/load', (id) => acpSessionLoad(id, session.sessionId, session.cwd), session.sessionId)
      : acpRequest(session, 'session/new', (id) => acpSessionNew(id, session.cwd)),
    encodeUser: (session, text, images) => acpRequest(session, 'session/prompt', (id) => acpPrompt(id, session.sessionId, text, images)),
    // A notification: no id, so nothing pending. The agent answers by ending
    // the prompt with stopReason `cancelled`; the manager's own `interrupting`
    // flag is what marks that result interrupted.
    encodeInterrupt: (session) => acpCancel(session.sessionId),
    encodePermission: (_session, requestId, input, answer, grant) => {
      const options = Array.isArray(input.__options) ? input.__options.filter((o): o is string => typeof o === 'string') : []
      const kinds = Array.isArray(input.__optionKinds) ? input.__optionKinds.map((k) => (typeof k === 'string' && k !== '' ? k : undefined)) : undefined
      return acpPermissionAnswer(requestId, acpOptionFor(options, answer, grant, kinds))
    }
  }
}

/**
 * M847. The person's own ACP command, split into a program and its
 * arguments. Main installs the reader at startup (agent-runtime.ts), so the
 * setting is read at SPAWN time, not when the app started: a command typed in
 * Settings applies to the next chat. Unset is `undefined`, and the manager then
 * refuses the send by the row's own `noCli`.
 */
export interface CustomAcpCommand {
  command: string
  args: string[]
}
let customAcp: () => CustomAcpCommand | undefined = () => undefined
export function setCustomAcpCommand(read: () => CustomAcpCommand | undefined): void {
  customAcp = read
}
export function customAcpCommand(): CustomAcpCommand | undefined {
  return customAcp()
}

/**
 * M847. The setting's words to a program and its arguments: split on
 * whitespace, no quoting (said in the setting's description), so a value is
 * never handed to a shell. Empty or blank is no command.
 */
export function splitAcpCommand(value: unknown): { program: string; args: string[] } | undefined {
  if (typeof value !== 'string') return undefined
  const words = value.trim().split(/\s+/).filter((w) => w !== '')
  const program = words[0]
  if (program === undefined) return undefined
  return { program, args: words.slice(1) }
}

/** M722. The app-server's twin of `acpRequest`: every request goes through the carry's pending map. */
function codexAppRequest(session: AdapterSession, method: CodexAppMethod, line: (id: number) => string, threadId?: string): string {
  const { rest, state } = readCodexAppCarry(session.carry)
  const id = state.nextId
  session.carry = writeCodexAppCarry(rest, noteCodexAppRequest(state, id, method, threadId))
  return line(id)
}

/** M722. What a thread opens with, read from the manager's session at the moment it opens. */
const threadOptions = (session: AdapterSession) => ({
  cwd: session.cwd,
  ...(session.agentOptions === undefined ? {} : { agentOptions: session.agentOptions }),
  ...(session.appendSystemPrompt === undefined ? {} : { appendSystemPrompt: session.appendSystemPrompt }),
  ...(session.sandbox === true ? { sandbox: true } : {})
})

/** M120. The row's tool-denying argv, appended when the chat is sandboxed; a row without them never reaches here (`send` refused by name). */
const sandboxTail = (backend: AgentBackend, input: BackendArgsInput): string[] => (input.sandbox === true ? [...(BACKENDS[backend].sandboxArgs ?? [])] : [])

export const BACKEND_ADAPTERS: Readonly<Record<AgentBackend, BackendAdapter>> = {
  claude: {
    args: (input) => [...headlessArgs({
      sessionId: input.sessionId,
      resume: input.resume,
      agentOptions: input.agentOptions,
      // M81. Rides EVERY spawn, fresh or resumed: the CLI keeps no record of
      // it, so a resumed supervisor without it would stop being one. Absent
      // stays absent — the builder tests presence.
      ...(input.appendSystemPrompt === undefined ? {} : { appendSystemPrompt: input.appendSystemPrompt }),
      ...(input.browserDir === undefined ? {} : { browserDir: input.browserDir })
    }), ...sandboxTail('claude', input)],
    parseChunk: parseStreamChunk
  },
  codex: {
    // M1250. Read-only goes in as the option and not as the row's argv: `exec resume` has no --sandbox, so the
    // second message of a chat with no folder was refused by the CLI.
    args: (input) => codexArgs({ cwd: input.cwd, text: input.text, resume: input.resume, sessionId: input.sessionId, agentOptions: input.sandbox === true ? { ...input.agentOptions, sandbox: 'read-only' } : input.agentOptions }),
    parseChunk: parseCodexChunk
  },
  // M118. A row whose adapter has not landed THROWS by name rather than
  // borrowing claude's — a misrouted argv would spawn a real CLI with the
  // wrong flags and read as a hang. The manager never reaches here for a
  // backend whose binary is absent, and `binaries` carries no entry yet.
  // M118. codex's process model with the HOST's id: the parser is told the pinned id because the stream never states one.
  copilot: {
    args: (input) => [...copilotArgs({ cwd: input.cwd, text: input.text, resume: input.resume, sessionId: input.sessionId, agentOptions: input.agentOptions, ...(input.attachments === undefined ? {} : { attachments: input.attachments }) }), ...sandboxTail('copilot', input)],
    parseChunk: (chunk, carry, ctx) => parseCopilotChunk(chunk, carry, ctx)
  },
  // M119. `copilot --acp`: a resident process speaking JSON-RPC. The argv is
  // the same on every spawn — resume is a `session/load` REQUEST, not a flag
  // — and `resume` here is read by `openSession`, which the manager asks once
  // `initialize` has answered (the handshake is sequential, as measured; a
  // pipelined session/new was never recorded and is not assumed to work).
  acp: acpAdapter(() => ['--acp']),
  // M722. `codex app-server`: the same shape as ACP — a resident process, a
  // sequential handshake, an adopted id — with codex's own methods. The
  // server waits for the `initialized` NOTIFICATION after initialize's
  // answer, so it rides in front of the thread request on one write (two
  // lines; the runner adds the last newline).
  'codex-app': {
    args: () => ['app-server'],
    parseChunk: parseCodexAppChunk,
    handshake: (session) => codexAppRequest(session, 'initialize', (id) => codexAppInitialize(id)),
    openSession: (session, resume) => `${CODEX_APP_INITIALIZED}\n${resume
      ? codexAppRequest(session, 'thread/resume', (id) => codexAppThreadResume(id, session.sessionId, threadOptions(session)), session.sessionId)
      : codexAppRequest(session, 'thread/start', (id) => codexAppThreadStart(id, threadOptions(session)))}`,
    encodeUser: (session, text, images) => codexAppRequest(session, 'turn/start', (id) => codexAppTurnStart(id, session.sessionId, text, images)),
    // A request naming the RUNNING turn, which only the codec's state knows.
    // The turn then completes with status `interrupted`; the manager's own
    // `interrupting` flag marks that result interrupted.
    encodeInterrupt: (session) => {
      const { state } = readCodexAppCarry(session.carry)
      return codexAppRequest(session, 'turn/interrupt', (id) => codexAppTurnInterrupt(id, session.sessionId, state.turnId))
    },
    encodePermission: (_session, requestId, _input, answer, grant) => codexAppApprovalAnswer(requestId, codexAppDecision(answer, grant))
  },
  // M847. Gemini CLI 0.73.0 documents `--acp` (`--experimental-acp` is the
  // older spelling its reference still lists); OpenCode's door is a
  // subcommand. The custom row's argv is the setting's words after the first;
  // the first is the program, which the runtime resolves on the login PATH.
  gemini: acpAdapter(() => ['--acp']),
  opencode: acpAdapter(() => ['acp']),
  'acp-custom': acpAdapter(() => [...(customAcpCommand()?.args ?? [])])
}
