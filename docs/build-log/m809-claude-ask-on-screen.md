# M809: a Claude Code permission ask reads needs-you when it is drawn (lane AG)

M849's real recordings of the Claude Code TUI found that a panel waiting on a permission ask read
idle. This closes that, for Claude Code sessions the app starts and for ones a person starts by hand
in a terminal panel, without touching anyone's own Claude configuration.

## What the recordings said, in order of the fixes tried

1. **A per-launch way to make Claude Code say it is waiting.** It already exists: since M534 the
   app's Claude preset passes `--settings` with a `Notification` hook on `permission_prompt` that
   runs `tc hook waiting` (`CLAUDE_STATE_HOOKS`, `src/main/agent-args.ts`). Re-recorded with that
   exact hook shape (writing to a file the recorder watches), the hook fires with notifications on
   `auto` too, so M849's "never rings on auto" was true of a bare Claude only. But it fires at the
   same moment as the bell: about 6 s after the dialog is drawn (8.2 s drawn, 14.2 s hook, both
   recordings). For those 6 s the panel read busy, then idle. No setting was found that moves the
   notification earlier, and faking another terminal's identity was ruled out.
2. **The detector reads the ask off the screen.** Done here. `scanChunk` now keeps a short tail of
   the screen's printable text and asks when it sees Claude Code's dialog: "Do you want to ...?"
   followed closely by the selector on "1. Yes". The words arrive placed by cursor moves (CSI ...G)
   rather than separated by spaces, so CSI and charset escapes are read as a gap, never as text.
   The ask is an agent signal (`source: 'output'`, `wants-you`, the question as its words), so it
   reaches the state machine through the same `signalEvent` door as an OSC 9 notification.
3. **A setup row that turns on Claude Code's bell.** Not needed: 2 holds for every session the
   recordings cover, and the bell would only repeat what the screen already said.

## The recordings

`claude-code.rec.json` is Claude Code as the app's preset starts it (the app's three hooks, notifications
on `auto`). `claude-code-bare.rec.json` is Claude Code started by hand in a terminal panel (no hooks).
Both replace M849's two (the bell variant and the plain-auto one). Same scripted model and the same
turn as M849, plus a needs-you label 1.3 s after the dialog is drawn.

| | before | after |
|---|---|---|
| started by the app | 12 of 14 (the ask read busy, then idle, until the hook) | 14 of 14 |
| started by hand | 10 of 14 (the ask read idle throughout) | 14 of 14 |

## Checks, each watched red with the change stashed

- `verify:agent-state screen-ask.1`–`.4`: the dialog as 2.1.337 draws it is one ask with its words;
  split across two flushes at every byte it is still one; prose that asks a question, or a list
  without the selector, is not an ask; the same bytes never ask twice, and a BEL after a CSI still
  rings.
- `verify:agent-bench bench.ask.1`: every ask in both recordings reads needs-you from when it is
  drawn, the hand-started one scores as well as the app-started one, and with the screen read taken
  out those moments go wrong again.
- `bench.ask.2`: across every recording, a screen ask happens only while the dialog is up; the bash
  session yields none.
- The replay now maps the `waiting` and `busy` hooks as `pty-manager.ts`'s `hook()` does (bell and
  output), so the bench scores what the app's preset really sends.

## Limits

- The pattern is Claude Code's English wording. A future CLI release that rewords the dialog drops
  back to the 6 s hook for app-started sessions and to idle for hand-started ones; the weekly drift
  watch (M842) does not see wording, so a re-recording with a new Claude Code is how it is noticed.
- Text that reproduces the dialog exactly (the question, then `❯ 1. Yes`) asks once. A keystroke
  clears it, as it clears a bell.
