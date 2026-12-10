# M847: chat panels for Gemini CLI, OpenCode and a custom ACP command (AG4)

Copilot's ACP door (M119) was built against one agent. This adds three more rows on the same door:
**Gemini CLI** (`gemini --acp`), **OpenCode** (`opencode acp`) and **a custom ACP command** (any
agent that speaks the Agent Client Protocol, named in Settings). All three are **opt-in**: they
appear only with **Labs → Show more agents in chat (preview)** (`labs.agents`) turned on, and only
when the CLI is found (or a command is set). Each still owes one real signed-in turn.

## What was looked up first

The vendor doc sites (geminicli.com, opencode.ai, agentclientprotocol.com) are refused by this
cloud's proxy, so the current docs were read from what each project ships on npm on 2026-12-10:
the ACP schema in `@agentclientprotocol/sdk` 2.13.2 (`schema/v1/schema.json`), Gemini CLI 0.73.0's
bundled `docs/cli/acp-mode.md` (`--acp`; `--experimental-acp` is the old spelling), and OpenCode
1.19.6's `acp` command.

## How the recordings were made

No agent token exists in the cloud, and none was used. The **real** CLIs were installed from npm
in scratch and pointed at a scripted model server on 127.0.0.1
(`scripts/fixtures/agent-session/acp-more/fake-models.cjs`: Gemini's `streamGenerateContent`, an
OpenAI-compatible chat endpoint). `probe-client.cjs` beside it talks to each CLI exactly the way the
app does (both client capabilities declined). So every line in the seven `.log` files is the CLI's
own; only the model's words were scripted.

| Recording | What it shows |
|---|---|
| `gemini-pong.log` | handshake, `loadSession: true`, `image: true`, one turn, usage |
| `gemini-shell.log` | a tool call and Gemini's own permission request: ids `proceed_always`, `proceed_once`, `cancel` |
| `gemini-load.log` | `session/load` replaying the history before it answers |
| `gemini-signed-out.log` | no sign-in: `session/new` answers `-32000` "Gemini API key is missing or not configured." |
| `opencode-pong.log`, `opencode-ask.log`, `opencode-load.log` | the same for OpenCode; its ids are `once`, `always`, `reject` |

## What the recordings found

1. **A deny on Gemini granted the tool for the whole session.** `acpOptionFor` matched option
   **ids**, and Copilot's ids happen to be the protocol's kinds (`allow_once`...). Gemini's are not,
   so nothing matched and the rule fell back to the first option, `proceed_always`, for allow,
   grant and **deny** alike. OpenCode's grant answered `once`. The answer is now chosen by the
   option's **kind**; a deny never falls back to an allow, and with no reject offered it answers
   ACP's `cancelled` outcome. Copilot answers exactly as before.
2. **Signed out, the turn said only "Gemini API key is missing".** A `-32000` (ACP's
   authRequired) on `session/new` or `session/load` now keeps the CLI's sentence and adds the next
   step: open the agent once in a terminal panel and sign in.
3. **The two CLIs count input tokens differently.** Gemini 0.73.0's `inputTokens` includes cached
   reads (1200, of which 200 cached); OpenCode 1.19.6's excludes them (1000 plus 200 cached). The
   codec passes both through as reported. Neither row prices a turn (`reportsCost: false`, and the
   price table holds no Gemini or OpenCode rates), so no cost is wrong; a token total for Gemini
   counts its cached reads twice. Left as found, written here.

## What changed

- `shared/agent-backends.ts`: three rows, each with an `owed` sentence; `backendOffered`.
- `main/backend-adapters.ts`: one `acpAdapter(args)` for all four ACP rows; the custom command is
  read per send from `agents.acpCommand` (`splitAcpCommand`, `setCustomAcpCommand`), so setting it
  needs no restart. `main/bootstrap/agent-runtime.ts` resolves it on the login PATH.
- `shared/acp-transcript.ts`: the permission answer by kind, `__optionKinds`, the sign-in step.
- Opt-in: `labs.agents` (default off, not part of Full) and `agents.acpCommand`. The spawn sheet,
  Start work and the hand-off offer an owed row only when `backendAvailable` says yes, which needs
  the switch on. No "Ask a question" row is minted for an owed row (none has a read-only mode). The
  guide's support table does not count an owed row, so it still says what has been seen working.

## Checks

`verify:agents-acp` (new, plain tier, so it runs on every pull request): the codec over all seven
recordings, the permission answer per agent, the manager spawning each row with the right argv
and answering the recorded request, and the opt-in (`ag4.rows.*`, `ag4.gemini.*`,
`ag4.opencode.*`, `ag4.perm.*`, `ag4.manager.*`, `ag4.optin.*`). Older checks updated for three
more rows: `verify:agent-session registry.2`, `verify:palette backends.1`, `verify:layout codex.1`
(its "unknown backend" was `gemini`; it is now `aider`).

### Watched failing

- With `src/` stashed: the suite fails at `ag4.rows.1` and stops (`backendOffered` missing).
- With only the old `acp-transcript.ts`: 8 of 24 red. `ag4.perm.1` read
  `["proceed_always","proceed_always","proceed_always"]` for allow, grant and deny, and
  `ag4.manager.1` showed the deny line written as `proceed_always`. `ag4.gemini.4` red (no sign-in
  step). Copilot's `ag4.perm.3` stayed green, which is the point.

## Proven, and owed

**Proven against recordings:** the handshake, prompt, tool call, permission request and answer,
load and replay, and the signed-out refusal, for the real Gemini CLI 0.73.0 and OpenCode 1.19.6.

**Owed against a real signed-in CLI:** one turn with Google's and OpenCode's own models
(`npm run handcheck`, checks 26 and 27, in the `cli` group: each skips when not signed in). The
custom command can only be proven against the agent a person names. Until a real turn is seen,
the rows keep their `owed` sentence and stay behind `labs.agents`; dropping the sentence is what
lets them out.
