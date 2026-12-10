# M874: the diagnostics export shows what is in it (FB3)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane FB, the OUT lock). Stacked on
M872 and M873, and held as a draft until the 15 Dec launch has passed.

The plan's test: the preview lists every file and its scrub count.

## Why

"Export diagnostics" (the overlay, ⌘⌥D) wrote a file at once, and what was in it was a promise in
a code comment. It also left out the one file a maintainer asks for first, the crash log. A person
asked to send us a bundle should see it before it exists.

## What changed

- **Two steps in the overlay.** "Export diagnostics" now shows the files it would write: each
  file's name, size and how many secrets were replaced, a one-line note, and the text one click
  away. **Write these files** writes them; **Cancel** writes nothing.
- **What is written is exactly what was shown.** `diagnostics:preview` (bridge
  `diagnostics.prepare`) builds the bundle in MAIN and holds it under an id; `diagnostics:export`
  now takes that id and writes those bytes, once. A second build at write time could hold a crash
  record that arrived in between and that nobody looked at. An old or used id writes nothing and
  says to review again.
- **A folder, not a file:** `diagnostics/diagnostics-<time>/` with `diagnostics.json` (the
  overlay's snapshot) and, when there is one, `crash-log.jsonl` (the crash records, each line
  scrubbed again, half-written lines left out). Every file is written atomically with mode 0600.
- **Both files are scrubbed** with `telemetry.ts`'s `scrubText` (data folder and home replaced,
  then `redactSecrets`), so `redactSecrets`' caller list is unchanged. The snapshot has no room for
  a command, cwd or environment by construction; its one free-text field, the backend's reason, can
  name a path, and is now scrubbed too.

## Checks (each watched red first)

- `verify:file diag-preview.1`: both files listed with size and count; a token and a home path in
  the snapshot and a raw token in the crash log are replaced and counted; a half-written line is
  left out.
- `verify:file diag-preview.2`: the write is the preview: exactly the two previewed files land in
  one folder, a record appended after the preview is not in it, and an unknown or used id writes
  nothing.
- `verify:file diag-preview.3`: with no crash log the bundle is the snapshot alone.
- `verify:ipc` counts the new channel.

All three failed first (`132/135`: the functions did not exist).

## Found on the way

`verify:meta preview-readers.1` matches `.preview` anywhere in `src`, because a browser pane's
preview binding is provenance with a closed list of readers. The bridge method is `prepare` so the
export does not join that list; the channel keeps the plain name `diagnostics:preview`.
