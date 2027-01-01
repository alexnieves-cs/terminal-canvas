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
  it was done and had changed nothing. This holds for a room, a task dispatched on the canvas, a plan step's
  new agent when the step is in the task's lane, and a tournament's entrant. Anywhere else Codex
  starts as the person's own Codex settings say, read-only by default. In a lane `workspace-write` comes before those settings.
  A lane that is gone is opened as the home folder, and there Codex may only read, whatever it was to do in the lane. In a lane it cannot commit (git's folder stays read-only), so
  the app makes the commit, and it has no network unless the person's Codex settings give it one.

## Faults this found in the Codex door

Measured with codex-cli 0.180.0.

| Fault | What happened |
|---|---|
| `exec resume` starts read-only again, whatever the first turn had | It could build and then not fix. The setting and the model are now said on every turn. |
| `exec resume` has no `--sandbox` | The second message of a chat with no folder was refused by the CLI. It goes in as `-c sandbox_mode=…`. |
| A resume is refused in a folder that is no repository | The second message of a chat with no folder, again. The first turn's `--skip-git-repo-check` now goes on every turn. |
| A resume goes on in the folder the conversation began in | One that began in the home folder, because its lane was gone, would have written there once the lane was back. The folder is named on every turn. |
| `--ask-for-approval` in front of `exec` is taken and does nothing | The thread's own record still said `on-request`, and Codex turned each request down itself. It goes in as `-c approval_policy=…`. |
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

The approval setting and the sandbox were read back from Codex's own record of a thread: both turns `never` and `workspace-write` in a
lane, both turns `read-only` with no folder. After the folder was named on a resume, the real CLI was run again: a conversation goes on in the folder
the app opens, with that folder's rights, both ways.

**Left as they were**
- A message to Codex that starts with a dash is read as an option and refused, as before this. M1251 mended it.
- A Codex conversation saved before this has no lane options, so it stays read-only. A new one is needed.
- The start sheet shows the task's backend and does not know the agent's.
- An arrangement of several agents needs a CLI that takes an appended prompt. If the agent runs on Codex it is refused, and the
  refusal does not say the choice is the agent's. Only the first seat gets the agent's model.
- Codex cannot commit in its lane, and *Open pull request* on the canvas refuses a lane with no commits. A room is not affected.
- A room asks about some files even in an agent's own copy (M1240: `package.json`, `AGENTS.md`, makefiles, names that begin with a
  dot). Codex is never asked anything in its lane, so it can change those. They are in the change you are shown.

**Not tried:** Codex with its own model. Copilot, Gemini and OpenCode in a room: Gemini's part is played by a stand-in.
