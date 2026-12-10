# M848: codex closer to Claude, tokens and cost from codex's own session file (AG5)

A codex chat had no cost and an unreliable token count. Codex reports no dollar figure, and the
price table held only Claude models. This reads codex's own session file after every turn, sends
the tokens per model on the channel a terminal's usage already rides, and prices them. It also
tests the codex app-server door (M722, still opt-in) against the codex that ships today.

## What was looked up first

OpenAI's docs host is refused by this cloud's proxy, so the file's shape was read from what the
real codex-cli 0.175.0 (npm, 2026-12-10) writes: `CODEX_HOME/sessions/YYYY/MM/DD/rollout-<time>-
<thread id>.jsonl`, CODEX_HOME defaulting to `~/.codex`. The gpt-5.5 price ($5 in, $30 out per
million) is from OpenAI's GPT-5.5 launch post; the cached-input price ($0.50) is from price
trackers, because the pricing page itself could not be reached. Both are dated in
`shared/pricing.ts` and pinned by `verify:usage pricing.1`.

## How the recordings were made

No OpenAI key was used. The real codex was given a custom model provider in its config
(`model_providers.probe`, `wire_api = "responses"`) pointed at the scripted server from M847
(`fake-models.cjs`). Codex wrote its own files and its own wire; only the model's words and token
counts (1200 in, 200 cached, 7 out per call) were scripted.

| Recording | What it shows |
|---|---|
| `codex-sessions/rollout-…-01a25e51-9710-….jsonl` | `codex exec`, then `exec resume`: two turns, one call each |
| `codex-sessions/app-approval.jsonl` | `codex app-server`: one turn, an approval, two calls |
| `codex/pong-0175.jsonl`, `codex/resume-0175.jsonl` | the same exec turns as `--json` streams |
| `codex-app/turn-0175.log`, `codex-app/approval-0175.log` | the app-server wire for a turn and an approval |

## What the recordings found

1. **A resumed `codex exec` turn reports the whole thread.** In 0.175.0, `turn.completed.usage` on
   a resumed turn is the thread's total (2400 after two calls of 1200). The older recordings
   (0.156) were per turn. The manager sums the stream per turn, so a resumed chat counts every
   earlier turn again. The file has one `token_usage_record` per model call, each once, under its
   own model, which is what main now sends.
2. **A codex-app turn of several model calls reports only the last.** The approval turn spent 2000
   fresh input tokens; its `turn/completed` result carries 1000. Same fix: the file.
3. **OpenAI's input count includes the cached tokens** (and the output count includes reasoning).
   Fresh input is input minus cached minus cache writes, so cached tokens are priced at the cached
   rate, not twice.

The chat panel's own token line still shows the stream's figure (the manager is lane C's, and
changing what it sums changes what the app shows during the freeze). The Sessions table's cost
and token columns, which read the usage store, show the file's figure.

## What changed

- `shared/codex-session-file.ts` (pure): a rollout's text to tokens per model and turns. Prefers
  `token_usage_record` (deduplicated by `response_id`); an older file without them falls back to
  the last `token_count`'s thread total; a file with neither is undefined, never zero.
- `main/codex-session-reader.ts`: finds a thread's file by name, newest day first, remembers it,
  checks the file's own `session_meta` names the same thread. Never throws.
- `shared/agent-backends.ts`: `sessionFile: 'codex-rollout'` on the codex and codex-app rows.
- `main/bootstrap/agent-runtime.ts`: after each result of such a row, read and send `usage:panel`.
- `shared/pricing.ts`: gpt-5.5. A model the table does not price stays blank, never $0.

## Checks

`verify:codex-usage` (new, plain tier): `ag5.file.*` the parser over both rollouts and the
drift, `ag5.cost.*` the cost column filling ($0.01062 for the recorded thread) and the wiring,
`ag5.reader.*` the reader against a temporary CODEX_HOME, `ag5.app.*` the app-server codec over
the two 0.175.0 recordings (handshake, `item/commandExecution/requestApproval` answered with the
exact `{ decision: accept }` codex took, the new notifications ignored, one result per turn).

### Watched failing

- Before `shared/codex-session-file.ts` existed the suite did not build.
- With the pricing row, the `sessionFile` field and the runtime wiring stashed: 3 of 15 red
  (`ag5.cost.1` the price, `ag5.cost.3` the rows, `ag5.cost.4` the wiring).

## Proven, and owed

**Proven against recordings:** the file's records and arithmetic, the drift, the reader, the
price applied, and the app-server wire for a turn and an approval, all against codex 0.175.0.

**Owed against a real signed-in codex:** that a real turn's file reads back non-zero tokens under
the model a person uses and that the price matches OpenAI's bill (`npm run handcheck`, check 28,
`cli` group, skips when not signed in). Models other than gpt-5.5 stay unpriced until a row is
added. The app-server door stays opt-in as before; its turn against OpenAI's own model is still
owed (check 17).
