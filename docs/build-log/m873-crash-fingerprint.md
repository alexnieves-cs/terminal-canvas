# M873: a crash fingerprint in the title, and duplicates linked (FB2)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane FB). Stacked on M872 (FB1) and
held as a draft until the 15 Dec launch has passed.

The plan's test: two reports of one crash end up on one issue.

## What changed

- **`crashFingerprint`** (`shared/feedback.ts`): eight hex characters of WHAT broke, from the
  record's kind, the error's name and the top three stack frames reduced to a function name and a
  file name. Left out on purpose, because each differs between two people with the same bug: the
  message (it quotes ids and paths), the folders a file sits in, and line and column numbers (they
  move with every build). A frame-less record uses its message with the digits blanked. FNV-1a,
  because this module also runs in the renderer, where `node:crypto` does not exist.
- **The crash report's title ends in `[crash xxxxxxxx]`**, after the title's own cut, and the body
  STARTS with `<!-- crash-fingerprint: xxxxxxxx -->`: first, so the cut that fits a long body into
  a link (it takes from the end) never takes it, and in the body at all, so a person retitling the
  issue does not lose it. A crash with no record has no fingerprint, so unrelated force quits are
  never merged.
- **`.github/workflows/crash-duplicates.yml`** with `.github/scripts/crash-duplicates.cjs`, the
  same shape as M870's intake (plain node, the event file, `--self-test`, `--dry-run --issue N`).
  On a new, edited or reopened issue carrying a fingerprint: label it `crash`; if an older OPEN
  issue has the same fingerprint, comment pointing there, label `duplicate`, close, and tell the
  older issue about the new report; if the older one was closed as done, leave the new one open as
  a `regression` and tell the old one. Once linked, never again, so a maintainer can reopen.

## Checks (each watched red first)

- `verify:file crash-fingerprint.1`: the same crash on two Macs (different home folders, line
  numbers, ids in the message) gets one fingerprint; another error gets another; title and body
  carry it.
- `verify:file crash-fingerprint.2`: no record, no fingerprint.
- `verify:file crash-fingerprint.3`: the workflow's reader finds the app's fingerprint from the
  title, from the body after a retitle, and from a body cut to fit a link. This pins the two halves
  to each other, since nothing else would notice one changing its format.
- `node .github/scripts/crash-duplicates.cjs --self-test` (`dupes.1`–`.11`), run first in the
  workflow.

`crash-fingerprint.1` and `.2` failed first (`0/2 passed`: the function did not exist).

## Goes live when

Like every `issues` trigger, the workflow runs from the default branch's copy, so it acts only once
this reaches `main` (or `dev` becomes the default branch).
