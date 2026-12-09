# M725: the copilot door takes images, names any model, and has its flags checked weekly

Finding 4 of the unfinished-features audit (2026-12-08). The `copilot` row (M118) refused every
image, offered a model list pinned from three recorded turns, and its flags were checked by
nobody after September.

## What changed

- **Images go as files.** `copilot --help` (1.0.123) has `--attachment <path>`: "Attach a file
  (image or native document) to the initial prompt; only valid in non-interactive mode", and
  every copilot turn here is `-p`. The manager writes the turn's images through a new
  `attachmentFiles` dependency (`main/attachments.ts`) just before the turn's process spawns:
  owner-only files (0600 in a 0700 folder named by the session) under the app's temp folder. The
  argv carries one `--attachment <path>` per image, and the process's exit clears the folder, so
  a screenshot does not outlive its turn on disk. A queued turn keeps its images until it runs.
  The row now says `images: true`; a manager built without `attachmentFiles` (the test harnesses)
  still refuses an image by name, as before.
- **The model field is free text.** The CLI has no list command, and the router's
  `availableModels` in the stream is the handful it considered for one turn, not a catalogue.
  The pinned list hid every model shipped since M118. The sheet now shows the input every other
  row uses, with the models live sessions reported as suggestions (M99's rule: a fixed vendor
  list rots the day a model ships). Empty still means the CLI's `auto`.
- **Two owed checks** (`scripts/handcheck-steps.cjs`, `cli` group): 24 checks every flag the app
  can pass copilot (`copilotArgs` with a resume, a model and an attachment, plus the read-only
  tail) against `copilot --help`; 25 runs one real turn that must name the colour of a 1x1 red
  PNG sent through `--attachment`. The weekly handcheck workflow installs `@github/copilot` and
  passes `COPILOT_GITHUB_TOKEN` when the repository has it.

## What was checked here

- Arm 24 passed against GitHub Copilot CLI 1.0.123 in a cloud container: all 9 flags present.
- Arm 25 skipped: no Copilot sign-in here. It is owed to the weekly job once the secret exists.
- `pastesImagePath` stays "unmeasured": a path typed into the prompt is a different door from an
  attachment, and nobody has recorded what copilot does with one.

## Not done, on purpose

- **The ACP row stays opt-in.** The audit suggested preferring `copilot --acp`, which carries
  permission requests and an interrupt. It has no read-only mode, so a chat with no folder cannot
  run on it, and the copilot row is the one whose resume and stream were recorded. The sheet
  already shows the two rows' capability sentences side by side.

## Checks

- `verify:agent-session copilot.img.1` (an image send spawns with `--attachment` per image and
  the exit clears them) and `copilot.img.2` (the real writer: modes, bytes, extension, clear).
  `copilot.2.b` and `registry.2` updated; `verify:palette sandbox.1` expects free text.
- `verify:meta handcheck.1` pins the new step count.
- The `chat-copilot` shot scene's sentence and model field change, so its golden is stale until
  a person looks at the new picture (`verify:visual` is hand-run).
