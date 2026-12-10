# Sessions for the agent-state bench

`npm run agents:bench` replays each `*.json` here through the detector (`src/main/agent-state.ts`)
and scores what it said against what was happening. `npm run verify:agent-bench` is the same
replay as checks. The reasoning is at the top of `scripts/agent-bench.cjs`.

## What a fixture is

```json
{ "cli": "bash", "source": "recorded", "how": "...", "what": "...",
  "events": [
    { "at": 12, "out": "$ " },
    { "at": 2602, "input": "echo hello\r" },
    { "at": 5800, "hook": "stop" },
    { "at": 5606, "label": "idle" },
    { "at": 3003, "label": "idle", "known": "why the detector reads this wrong today" },
    { "at": 25000, "exit": true }
  ] }
```

`at` is milliseconds from the start. `out` is one chunk as the PTY handed it over. `input` is a
keystroke (the app treats typing into a panel as having seen it). `hook: "stop"` is Claude Code's
Stop hook. `label` is the truth at that moment, in the product's words: `working`, `idle`,
`needs-you`, `exited`.

**`source` is a claim.** `recorded` means a real pseudo-terminal, captured by
`scripts/agent-bench-record.py`, with nothing edited afterwards. `scripted` means written by hand
from what is known about the CLI, and the file's `basis` says what each part stands on. A scripted
session is a placeholder for a recording, and is replaced by one, never dressed up as one.

**What may be edited.** The captured chunks (`out`), their times and the keystrokes: never. The
labels and their `known` notes are the author's statement of the truth, not part of the capture, and
are corrected when they are wrong.

**`known` is a miss, written down.** The label states the truth; `known` says the detector gets it
wrong today and why. The bench prints these and stays green. Fixing the detector makes the label
read right, the suite then asks for the `known` to be removed, and the list stays true.

## Adding a CLI

1. Write a scenario beside the others in `scenarios/`: what to type, how long to wait, and a label
   wherever you know what the session is really doing. Put labels where a person would agree with
   them, a second or more clear of a change.
2. `npm run agents:record -- scripts/fixtures/agent-bench/scenarios/<name>.json scripts/fixtures/agent-bench/<name>.rec.json`
   on a machine where the CLI is installed and signed in, or, with no account at all, pointed at
   the scripted model server (`scripts/fixtures/agent-session/acp-more/fake-models.cjs`) through
   the scenario's `env`, as `scenarios/claude-code.json` does (M849). Start the server first, with
   the settings the scenario's `model` names. The session runs with an empty home and
   a bare environment, so read the file before committing it all the same: an agent prints what it
   was asked and what it read.
3. `npm run agents:bench`. A label that reads wrong is either a bug to fix or a `known` to write.
