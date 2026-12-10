# M854: a repository carries its own setup, inert until a person reads it (WF4)

The user-ready run's lane WF, item WF4. M312 made a repository's setup (install commands, services
with ports, the checks that decide done) a record the app keeps per repository under `userData`.
It was the PERSON's: written once on their machine, never in the repository. So a team wrote it
once each, and a new clone started with nothing.

## What changed

- **`tc init`** (`src/cli/tc-init.ts`) writes the detected setup, the same `detectSetup` draft the
  sheet opens on, into the repository as `.terminal-canvas/setup.json`, from any folder inside it.
  It needs no running app, refuses to overwrite without `--force`, and **runs nothing**: no install,
  no script, no check. The file has no root and no time, so it reads cleanly in a diff.
- **A clone OFFERS it.** `setup:read` answers a fourth kind, `offered`, when the repository has the
  file and the person has saved nothing for it. New task's Setup line says the repository carries a
  setup that is not in use until it is read and saved, and its button reads **Read the repository's
  setup…**. The sheet opens on the file's commands, names the file, and says "Nothing in it has run.
  Read each command". Save is the same save as before, and only a saved record is what `prepare`
  runs in a new lane. `prepare` was not changed: it still reads only `readSaved`.
- **A person's saved record wins** over the file: they already decided.
- **Presets** travel beside it as an ordinary pack, `.terminal-canvas/pack.json` (Export pack…). The
  sheet shows **Read the repository's presets…**, which opens the existing pack preview. That door
  adds every preset unreviewed, so the repository's presets meet the same "read before it runs" rule
  without a second reader.

## The boundary

What arrives from outside is inert until a person looks (the product's third rule). A clone of a
stranger's repository is a stranger's file, so:

1. Nothing reads `.terminal-canvas/setup.json` except to SHOW it. No path runs, prefills a check
   that runs, or hands it to an agent: every other `setup:read` consumer (board dispatch, the
   combine check, Start work's check placeholder, recipe preflight) gates on `kind === 'saved'`.
2. The root is where the file was found, never what it says (`root: "/etc"` is ignored).
3. Its own envelope (`kind: "terminal-canvas-setup"`, `v: 1`) and a 64 KB cap; another tool's JSON at
   that path is not offered, and the sheet says why.
4. A `.terminal-canvas` folder or a file in it that is a **symbolic link** is not followed, on read
   (not offered, the sheet says why) and on write (`tc init` refuses, even with `--force`, and
   creates the file exclusively, so a link planted between the remove and the write fails).
5. A command holding any control or format character (bidi overrides, zero-width characters, ESC)
   is dropped. This applies to every setup record, saved ones included: a command that reads as
   `npm test` while the shell runs something else would defeat the reading the file depends on.
6. The sheet's fields grow to show every command, up to the twelve a field may hold, so none sits
   out of sight below a two-row box.

## The critic

A fresh-context read of the diff found nothing that runs without a Save, and five should-fix items,
all fixed here: the folder-link write and delete through `tc init` (4), an unhandled rejection on a
write error (now exit 1), invisible characters (5), commands out of sight (6), and the read side
following a linked folder (4). Not changed: the read is lstat then read by path, a small window for
a file shown and never run.

## The checks (plain tier, every PR, `verify:workflow-fit`)

- `wf4.file.1` round trip without root or time; the root is the caller's; wrong kind, newer version,
  empty, bad JSON and oversized are not offered. `wf4.file.2` control, zero-width and bidi commands
  are dropped.
- `wf4.inert.1` a clone offers the file and its pack, `prepare` answers `no-setup` and the install's
  marker is not written; after a save it reads `saved` and prepares. `wf4.inert.2` a linked file is
  not offered, with the reason.
- `wf4.init.1` `tc init` from a subfolder writes to the root, refuses a second time and outside a
  repository, `--force` writes, and nothing ran (a `postinstall` marker is absent).
- `wf4.link.1` a linked `.terminal-canvas` is refused both ways and the target file is untouched.
- `wf4.say.1` the sheet's and Start work's copy.

Watched failing first: the first six were red before the change. `wf4.file.2` and `wf4.link.1` were
added after the critic and were red against the pre-critic code.

## Owed

The guide page is [docs/guide/repo-setup.md](../guide/repo-setup.md) (Q-013, written after #204 merged). Not built: when a saved
record and the repository's file later differ (a teammate changed the file), the app does not yet
offer the update. That is a follow-up, written down here rather than guessed at.

Built during the launch freeze and held in draft #204; merged on 10 Dec when the freeze was lifted.
