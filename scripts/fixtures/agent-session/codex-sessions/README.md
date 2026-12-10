# codex session files (M848)

Rollout files written by the real codex-cli 0.175.0 on 2026-12-10, in the cloud, with a custom
model provider (`model_providers.probe` in `CODEX_HOME/config.toml`, `wire_api = "responses"`)
pointed at `../acp-more/fake-models.cjs` on 127.0.0.1. Every record is codex's own; the model's
words and token counts (1200 in, 200 cached, 7 out per call) were scripted. No OpenAI key was used.

- `rollout-…-01a25e51-9710-….jsonl`: `codex exec`, then `codex exec resume` on the same thread.
  Kept under codex's own file name, because the reader finds a thread's file by that name.
- `app-approval.jsonl`: `codex app-server`, one turn whose command asked for approval
  (`../codex-app/approval-0175.log` is the same turn's wire).

Strings over 1500 characters (codex's base instructions, the developer message) are replaced
with `[trimmed for the fixture: N chars]`. Paths are rewritten to `/tmp/probe`. Nothing else was
edited. Read by `verify:codex-usage`.
