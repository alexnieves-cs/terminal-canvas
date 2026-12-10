# M845: a shell's end mark settles a panel idle at once

**Written during the launch freeze and kept as a patch** (it was draft #195, closed so the lead's
branch stayed free). Alex dropped the 15 Dec launch date on 10 Dec, so it lands now.

**Found by the bench.** M843's agent-state bench replays a real bash session and scores what the
detector said against what was happening. One of its two known misses: after a command ends, the
panel still reads working for `agent.idleAfterMs` (1500 ms by default), because the detector's only
evidence of "finished" is silence. The shell had already said so. The app injects OSC 133 marks
into the shell it starts (`main/shell-integration.ts`) and scans for them (`scanChunk`), but the
marks were only painted, never fed to the state machine.

**The change.** In `pty-manager.ts`'s `enqueue`, a chunk that carries an end mark (OSC 133 D)
applies a `done` event after the chunk's `output` event. `done` is the event Claude Code's Stop hook
already uses, so the rules are the same: the panel settles idle, output that follows within
`DONE_SETTLE_MS` is the prompt's repaint and does not flip it back to working, and `wants-you`
stays sticky. A panel that exited stays exited.

**What it does not do.** The START mark (OSC 133 C) is not an input. A command that is running may
itself be waiting for a person, the common case being an agent CLI started from this shell, so "a
command is running" cannot mean "working". The bench's remaining known miss (a command that prints
nothing reads idle after the idle window) stays, with that reason on it.

**Checks.** `npm run agents:bench`: the bash recording reads 11 of 12 moments right, up from 10,
and the one left is the known miss above. `verify:agent-bench bench.3` no longer lists the
end-of-command label as a known miss (leaving the note in fails the check as a stale known miss).
`bench.6` pins the order in `enqueue` as text: output, then the end mark as done, then the bell,
then the agent signals. The bench's replay (`scripts/agent-bench.cjs`) mirrors the same order, so
the score is of the code that ships. `verify:agent-state` is unchanged and green.

**Owed.** A real Claude Code TUI recording for the bench (the Claude fixture is written by hand
and says so), so the Stop hook path is scored on a recorded session too.
