# M872: report a crash without a server (FB1)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane FB, the OUT lock). Held as a
draft until the 15 Dec launch has passed, because it changes what the app shows.

The plan's test: critic-reviewed, and the count of replaced secrets is shown before sending.

## Why

There is no maintainers' crash address (`PROJECT_DSN` in `main/telemetry.ts` is empty, and getting
one needs Alex). Until then a crash the app recorded stayed in `crash-log.jsonl` on the person's
Mac, and the only way to tell us was to find that file and paste it by hand. The reopen notice
already says "Terminal Canvas closed unexpectedly last time", at the one moment a person is
thinking about the crash, so the report starts there.

## What changed

- **The crash line in the reopen notice has "report this".** It asks main for a draft and shows,
  in the notice: how many crash records go, how many secrets were replaced, a "What is in it" fold
  with the whole body, and two buttons, **open the draft** and **not now**. Only "open the draft"
  opens anything: a GitHub `issues/new` link in the person's browser, through the `link:open` door
  M190's feedback draft uses. Nothing is posted; the person reads, edits and submits it, or closes
  the tab.
- **`main/crash-report.ts`** reads the crash log for the report: whole records only (a line cut
  off by the crash is skipped), only records written before this launch (`LAUNCHED_AT`, taken
  first thing in `main/index.ts`), newest first, at most three. Each record's paths are scrubbed
  again with this run's data and home folders.
- **`shared/feedback.ts`** gained `buildCrashReport` and `crashReportSentence`. The body holds the
  version, the platform, and for each record its kind, phase, time, error and the top twelve lines
  of its stack. It is scrubbed again as one string. The count is the records' own `redactions`
  plus this pass's. The URL is cut to fit by the same measured loop as feedback (factored into
  `fitDraft`), with a line saying so.
- **A new channel**, `crash:report-draft`, on `window.canvas.session.crashReport()`. The inert
  default (a harness without the deps) answers a draft of no records.
- A crash with no record (a force quit, a power loss) still gets an honest draft: "No error was
  recorded", and the sentence says the draft holds only the version and platform.

## How it is built, and why

- **Scrubbed twice on purpose.** The records were scrubbed when written, but by the scrubber of
  the build that wrote them; a rule added since never saw them. And a file on disk is something
  anything could append to. The check plants a raw token in a record and finds it gone.
- **`redactSecrets`' caller list did not grow.** The new scrub lives in `feedback.ts`, already a
  named caller (`verify:verbs gate.2`), and the path pass reuses `telemetry.ts`'s `scrubText`.
- **The count comes first, in a step of its own.** A count shown after the browser opened would be
  a receipt, not a choice.
- **Only records from before this launch.** This run may already have recorded something of its own
  (a renderer reload), and that is not the crash the notice is about.

## Checks (each watched red first)

- `verify:file crash-report.1`: a token planted in a raw record never reaches the body or the URL,
  the count adds both halves, the body has kind, error and stack and says nothing has been sent, and
  the sentence names the count.
- `verify:file crash-report.2`: no records gives an honest draft and "Nothing looked like a secret".
- `verify:file crash-report.3`: the reader skips a malformed line and a record from this run, keeps
  the newest three, and replaces a home path as it reads.
- `verify:reliability report.1` (Electron, nightly): a killed app with a planted raw token in its
  crash log relaunches; "report this" on the crash line shows the count (at least one) and a body
  without the token, before anything opens.

The three plain-node checks failed first (`0/3 passed`: neither function existed) and pass now.

## Left for later

- FB2 (M873) adds a fingerprint to the title and a workflow that links duplicates.
- RL4 (M865) adds "open the previous canvas" to the same crash line.
