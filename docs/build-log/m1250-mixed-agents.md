# M1250: agents of different makers and models share one room

What an agent runs on is kept with the agent: which CLI answers for it and which model, who chose that, why, and what it was
before. Claude can build, Codex break and something else read. There is no screen for it yet.

## How it goes

- `shared/agent-engine.ts` has all of it. `startOn(agent, task)` is what a new conversation is started with. `changeEngine` and
  `undoEngine` return the agent to save.
- The agent's own choice comes before the task's, and the task's before the app's default.
- The two doors that start a conversation for a room ask `startOn`: the canvas's dispatch (`useBoardVerbs.ts`) and the runner's
  `join` (`one/room/hands.ts`).
- A conversation keeps what it was started with. So a change is for the agent's **next piece of work**: fixing what it built
  goes on in the conversation that built it.

## Decisions worth knowing

- **What you fixed, the lead leaves alone.** The refusal says so. You can still change it.
- **A model is refused where the app cannot pass it on.** `takesModel` in the registry is `false` for the ACP rows (Copilot over
  ACP, Gemini, OpenCode, a custom one): no way to tell them has been measured, and a choice that reached nobody would be shown as made.
- **Codex in a lane gets `workspace-write` and never asks.** `codex exec` starts read-only. An agent that was to build there said
  it was done and had changed nothing. This holds for a room and for a task dispatched on the canvas,
  and comes before a sandbox the person set in Codex's own settings. It cannot commit there (git's folder stays read-only), so
  the app makes the commit, and it has no network unless the person's Codex settings give it one.

## Four faults this found in the Codex door

Measured with codex-cli 0.180.0.

| Fault | What happened |
|---|---|
| `exec resume` starts read-only again, whatever the first turn had | It could build and then not fix. The setting and the model are now said on every turn. |
| `exec resume` has no `--sandbox` | The second message of a chat with no folder was refused by the CLI. It goes in as `-c sandbox_mode=…`. |
| Edits made with `apply_patch` (`file_change`) were left out of the conversation, tool calls and searches too | A room took the agent's own edit for the person's. An item the reader does not know is now kept as unknown, not dropped. |
| Items are counted from 0 in every process, and every message is a process | The second answer took the place of the first. The process is now part of the id. |

The rule that accepts work (`main/bootstrap/accept-rules-wiring.ts`) still reads only Claude Code's record as whole, so under *Ask if risky* work Codex touched is yours.

## Checks

`scripts/verify-one-agents.cjs`: stand-ins that speak each maker's protocol. The session manager, adapters, codecs, runner and
review engine are the app's, over a real repository. The canvas's own verbs are small ones made for the check, so the real
dispatch is covered by reading its source and by the live runs. `scripts/cli-drift.cjs` now looks at `exec resume` too.

Tried in the built app with nobody pressing anything (`scripts/one-room-live.cjs`, which takes `TC_LIVE_ENGINES` now), 2026-12-24.
Claude was real and signed in. **Codex was the real CLI with a scripted model behind it**, since nothing here is signed in to it.

- A small Claude model built, Codex tried to break it, a bigger Claude model read it. The reader found a pattern that takes 44
  seconds on a thousand spaces; the builder fixed it; Codex tried again; the reader said clean. 218 seconds.
- Codex built it wrong, Claude broke it with a failing test, Codex fixed it in the same conversation, Claude held. The reader then
  asked for a file to be removed, which the script had no answer for, and the room said it was blocked.

**An older app** (7.0.0) that opens and saves the same file drops what an agent runs on. Nothing else changes.

**Left as they were:** a tournament's Codex entrant and a plan step's Codex agent do not go through `startOn`, so they still start
read-only. The start sheet shows the task's backend and does not know the agent's.

**Not tried:** Codex with its own model. Copilot, Gemini and OpenCode in a room: Gemini's part is played by a stand-in.
