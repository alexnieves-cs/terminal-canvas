# M722: codex through its app server

Finding C1 of the unfinished-features audit (2026-12-08). The codex door was `codex exec --json`:
one process per turn, with no interrupt, no permission question, no appended prompt and no image
block. `codex app-server` is codex's own JSON-RPC door (the one its IDE extension uses), and every
one of those is a request or a parameter there. This adds it as a fifth backend row, `codex-app`,
labelled "codex (app server)". It is opt-in: the `codex` row and `codex exec` stay the default for
a codex chat, and nothing that already works moves.

## What was built

- **`src/shared/codex-app-transcript.ts`**, the codec, modelled on the ACP codec (M119): a pending
  map so every response is read by what was asked, the running turn's id kept for the interrupt,
  deltas as the live view and `item/completed` as the stored record, commands, file changes and MCP
  calls as tool_use / tool_result pairs, approval requests as permission requests, usage from
  `thread/tokenUsage/updated` with the cached tokens taken out of input (codex exec's rule).
- **The row** in `shared/agent-backends.ts`: resident, a handshake, interrupts, asks permission,
  takes an appended prompt (`developerInstructions`), adopts its thread id, resumes with
  `thread/resume`, no cost claimed, images declined until someone measures them. Its read-only
  sandbox for a chat with no folder is a `thread/start` parameter, so its `sandboxArgs` is empty.
- **The adapter** in `main/backend-adapters.ts`: `initialize` as the handshake, then the
  `initialized` notification and `thread/start` (or `thread/resume`) as the opening; `turn/start`
  per message; `turn/interrupt` naming the running turn; approvals answered `accept`,
  `acceptForSession` (M98's grant, codex's own word) or `decline`.
- The tables keyed by every backend (the spawn sheet's ids and preset kind, availability, the
  resume-lost sentence, the window table) and main's binary map: the codex binary serves this row.

## What was measured and what was not

Recorded against codex-cli 0.174.0 in a cloud container (`scripts/fixtures/agent-session/codex-app/`,
with `probe-client.cjs`): the handshake, `thread/start`, `turn/start`, an interrupt (`{}` then
`turn/completed` with status `interrupted`), a resume, and a resume of a thread that does not
exist ("no rollout found for thread id …"). The container could not reach the model, so a whole
turn's items in `turn.log` are written from codex's generated schema, and the file says which
lines are which. **Owed:** one real turn on a signed-in Mac, recorded with the probe, replacing
the schema-written half of `turn.log`; and the image path, which the row declines until then.

Not answered, counted as `unknown` by method: `item/permissions/requestApproval`,
`item/tool/requestUserInput` and the legacy `execCommandApproval` / `applyPatchApproval`. With
`on-request` approvals and the v2 surface they were not seen; a turn that sends one waits until
the person interrupts it.

## Checks

`verify:agent-session` `codex-app.1`–`.6`: the codec over `turn.log` and the recorded interrupt,
the whole wire through the manager (spawn, handshake order, held prompt, approval answers,
interrupt), resume and its recorded refusal, the read-only thread, and the row next to an
unchanged `codex` row. `registry.2` now lists five ids and allows an empty sandbox tail only on a
handshake row. `verify:palette` `backends.1`, `start.backend.1` (codex through the app server can
carry an arrangement's appended prompt, so it is degraded there rather than refused) and
`palette.undo.1` (its row cap follows the registry: 16).
