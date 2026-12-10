# M843: an agent-state accuracy bench (AG7)

The detector (`src/main/agent-state.ts`) is what paints a panel working, idle or wanting you.
`verify:agent-state` proves each of its transitions one at a time. Nothing said whether the whole
machine, fed a real session at real timing, tells a person the truth. This does.

- **The bench.** `scripts/agent-bench.cjs` replays a session through the detector the way
  `pty-manager`'s `enqueue` feeds it (scan, write the position back, output, then bell, then the
  agent signals; a keystroke is an acknowledge; the idle tick every 500 ms) and scores each labelled
  moment. `npm run agents:bench` prints the score per CLI and per state. The app's tick started when
  the app did, not when the session did, so every label is scored under five tick phases and counts
  only when it is right under all of them.
- **A real recording.** `scripts/fixtures/agent-bench/bash.rec.json` is an interactive bash, started
  with the app's own OSC 133 startup file, captured through a pseudo-terminal by
  `scripts/agent-bench-record.py` (`npm run agents:record`): a quick command, a chatty loop, a quiet
  `sleep`, a bell, an answer, exit. Nothing was edited after capture. A second, separate recording
  of the same scenario scored the same, so the result is not one lucky run.
- **A Claude Code session that says what it is.** `claude-code.scripted.json` is written by hand,
  and its `source` and `basis` say so. It could not be recorded here: a recording needs a signed-in
  Claude Code, and this run does not have one. Each part stands on something measured elsewhere:
  the title ending in BEL, the longest gap measured inside a turn (1226 ms), the Stop hook and the
  repaint after it, a bell and an OSC 9 notification for a permission ask.
- **Checks** (`verify:agent-bench`, plain tier, so on every pull request): `bench.2` every labelled
  moment reads right at the shipped idle default; `bench.3` the known misses are still misses;
  `bench.4` a scanner that rings on every BEL turns both sessions red; `bench.5` an idle default
  under the longest measured gap reads a working Claude Code as idle and the bench says so;
  `bench.6` the replay's order still matches `pty-manager`, read as text; `bench.7` a fixture says
  whether it was recorded or written by hand.

## What the recording found

Bash reads right at 10 of 12 moments. The two misses are real, and they are written into the
fixture as `known`, with the reason, where the bench prints them on every run:

1. **A finished command reads working for up to two seconds.** Idle is inferred from 1500 ms of
   silence. The shell's own end mark (OSC 133 D) says the command ended at once.
2. **A command that prints nothing reads idle.** `sleep 5` is working, and after 1500 ms the panel
   says idle. The shell's start mark (OSC 133 C) says a command is still running.

The scanner already reads both marks (they feed the Work ledger); the state machine does not take
them as input. The two are not equally fixable:

- The END mark can simply be heard: a finished command settles idle at once, the way Claude Code's
  Stop hook ends a turn. That changes what the app shows, so it waits for the launch freeze to lift.
  The change is written and kept as a patch (M845); with it the first label reads right and
  `bench.3` asks for its `known` note to come off, which is the bench doing its job.
- The START mark cannot. A command that is running may itself be waiting for a person: an agent CLI
  started from this shell runs from its start mark until it exits, and most of that time it is idle
  or asking. "A command is running" is not "working", so the second miss stays a known miss until
  there is a better signal than silence.

*(Corrected the day it was written: the first version of this section said both misses would be
fixed by listening to the marks.)*

## Watched failing

- `bench.2`: with the chatty loop's first `working` label changed to `idle`, red
  (`bash.rec.json: 7206ms was idle, read busy`).
- `bench.3`: with a passing `needs-you` label marked `known`, red (listed as stale).
- `bench.4` and `bench.5` are themselves the proof that the bench goes red: a broken scanner and a
  lowered default each produce wrong readings, printed in the check's detail.

## Owed

- ~~A real recording of the Claude Code TUI to replace the hand-written session.~~ Done in M849
  without a signed-in machine: the real CLI against a scripted local model
  ([log](m849-claude-code-tui-recording.md)). `claude-code.scripted.json` is gone.
- Recordings for Codex, Gemini CLI and the other built-in CLIs, as they can be made.
