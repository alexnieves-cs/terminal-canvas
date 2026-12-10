# M849: the agent-state bench scores a real Claude Code TUI (AG7 follow-up)

M843 built the agent-state bench with a real bash recording and a Claude Code session written by
hand, because a recording seemed to need a signed-in Claude Code. It does not. This replaces the
hand-written session with two recordings of the real Claude Code TUI, made through a real
pseudo-terminal with no account and no key, and rewrites the one check that leaned on the script.

## How the recordings were made

The same trick as M847 and M848: the CLI is real and only the model is scripted. The public
`@anthropic-ai/claude-code` 2.1.337 from npm was started in a PTY with `ANTHROPIC_BASE_URL`
pointed at `scripts/fixtures/agent-session/acp-more/fake-models.cjs`, which now also serves
Anthropic's `/v1/messages` stream (`SCRIPT=shell CMD='touch probe.txt' SLOW_MS=3000`). The model
pauses 3 s, asks to run one shell command, then answers word by word. Every byte of the terminal,
the permission ask, the bell and the Stop hook are Claude Code's own.

`scripts/agent-bench-record.py` grew three scenario keys for this: `env` (with `{home}` and
`{path}`, so no folder of the machine lands in a scenario), `home_files` (the "already set up"
record and a settings file, written into the empty home first) and `stop_hook`. The Stop hook is
a real hook in that settings file that appends a line to a file; the recorder watches the file and
stamps `hook: "stop"` when Claude Code really fired it, instead of a hand-placed step.

One turn, as a person would have it: a prompt, the panel left (xterm's focus-out report, which the
app sends when a person clicks away), a permission ask, the panel clicked again, Enter to allow,
the answer, `/exit`. Two scenarios differ in one setting:

| Fixture | Notifications | What the bench says |
|---|---|---|
| `claude-code.rec.json` | `preferredNotifChannel: terminal_bell` | 12 of 13 right. The ask reads idle until the bell |
| `claude-code-default.rec.json` | left on `auto` | 10 of 13 right. The ask reads idle throughout |

Each scenario was recorded several times while it was being tuned; the readings did not change
between runs.

## What the recordings found

- **The bell comes about 6 s after the ask.** Claude Code draws the permission prompt, goes
  quiet, and rings the terminal bell roughly 6 s later (8.2 s drawn, 14.2 s rang). Until then the
  panel reads idle. Written down as a `known` miss.
- **On `auto` there is no bell at all here.** The app sets `TERM` but no `TERM_PROGRAM` of its own,
  so Claude Code does not recognise the terminal and sends nothing for a permission ask: a waiting
  Claude Code reads idle for as long as it waits. Three `known` misses. Setting
  `preferredNotifChannel` to `terminal_bell` fixes it, which the first fixture shows. Whether the
  app should set that for a person, or teach the guide to say so, is left for a product call.
- **The TUI is never quiet while it works.** The spinner and the title glyph repaint every 100 to
  450 ms, even while the model says nothing for 3 s. The longest silence inside a working span of
  either recording is 450 ms, well under the 1500 ms idle default, which matches the
  settings-schema comment's guess that a panel's gaps are shorter than the headless stream's.
- **Unfocused, the prompt stops blinking.** With focus the permission ask blinks a dot every
  ~600 ms, which would read busy; after a focus-out it stops. The recordings take the unfocused
  case because that is the one where the panel's state matters.

> **Corrected by M809.** The app's own Claude preset passes a Notification hook (M534) that
> fires on `auto` too, at the same moment the bell would, so "reads idle throughout" was true only
> of a Claude started by hand. M809 re-recorded both cases with the app's hooks and reads the ask
> off the screen; these two fixtures were replaced.

## Checks

- `verify:agent-bench bench.5` was written for the script's 1226 ms gap and went red against the
  real recordings (no flicker at a 1000 ms default, because the real TUI has no such gap). It now
  reads the longest quiet stretch inside a working span from the recorded fixtures, requires the
  default to sit above both it and the headless 1226 ms, and still proves the bench can see a
  default that is too low: at 100 ms, under the spinner's beat, a working Claude Code reads idle.
- `bench.1`, `bench.2`, `bench.3`, `bench.4` and `bench.7` hold unchanged against the recordings,
  `bench.4` included: a scanner that rings on every BEL rings on Claude Code's titles.

## Not done

- Claude Code's model name in the banner reads whatever this container's build reports; the
  recordings say `Opus 5.5 · API Usage Billing` and a temporary home folder. Nothing personal is in
  them (`bench.7` checks for home paths).
- Recordings of Codex, Gemini CLI and OpenCode TUIs can be made the same way and are still owed.
