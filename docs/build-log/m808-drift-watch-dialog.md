# M808: the weekly drift watch notices a reworded Claude Code permission dialog (lane AG)

M809 reads Claude Code's permission ask off the screen, from the dialog's English wording as
2.1.337 draws it. A release that rewords the dialog would stop that silently: the panel would read
idle again until the Notification hook, about 6 s later, and nothing would go red. This makes the
weekly agent-CLI drift watch (M842, the `cli-drift` issue) notice.

## Does the recording run unattended? Yes

The recording trick needs nothing a CI runner lacks: the CLI from npm (the watch already installs the
newest release into a throwaway prefix), the scripted local model (`fake-models.cjs`, plain node),
and the bench's recorder (`agent-bench-record.py`, python3's own `pty`). No secret, no sign-in, no
vendor reached. So `scripts/cli-drift.cjs` now, for Claude Code only:

1. starts the scripted model on a free port;
2. records the bench's own scenario (`scenarios/claude-code.json`: the app's hooks, notifications on
   auto, one permission turn) against the newest release, through a real PTY;
3. scans the recording with the app's `scanChunk`, and reports drift when the dialog is drawn but
   not read as an ask (quoting the dialog's new words), when the app's Notification hook did not fire
   for it, or when the scripted turn never reached a dialog at all.

The recording is written beside the report, so the weekly artifact carries the new wording. Drift
lands in the same `cli-drift` issue as a dropped flag.

Run here against the newest release (2.1.337 today): `OK, and its permission dialog is read off the
screen`.

## Checks

`node scripts/cli-drift.cjs --self-test` (the workflow's first step), each watched red with M809's
pattern broken:

- `drift.11`: the committed recording reads its dialog once, fires the hook, and names 2.1.337.
- `drift.12`: the same recording with the dialog reworded is drift, and the problem quotes the new
  words.
- `drift.13`: the dialog without the Notification hook is drift.

## Not done

Gemini CLI and OpenCode are not re-recorded weekly. Their ACP recordings (M847) prove how the app
answers a permission request by the option's kind, and re-checking that needs the ACP probe client
driven through a full turn per CLI, with OpenCode installed by a vendor script that the drift watch
deliberately does not run. The flag and binary checks still cover Gemini CLI.
