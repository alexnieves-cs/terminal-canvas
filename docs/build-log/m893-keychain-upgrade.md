# M893: the keychain move, proved on a Mac runner's keychain

Owed by M805, and the one thing that held 6.6.0: does Electron 45's async `decryptStringAsync`
open what Electron 43's sync `encryptString` wrote? The cloud runners have no keychain, and the
Mac runner's Electron suites use Chromium's mock keychain, so nothing had tested it.

## The workflow

`.github/workflows/keychain-upgrade.yml` is dispatch-only (`old_ref`, default `v6.5.0`) on
`macos-latest`. It checks out the old release and this tree side by side, installs both and
builds this one. Then it runs `scripts/keychain-upgrade.cjs`:

1. **The old release writes.** `scripts/keychain-upgrade/write-old.ts` is bundled by the OLD
   tree's esbuild from the OLD tree's own credential store, crypto and transcript log, and run
   in the old Electron with the dev app's name (`terminal-canvas`) and a scratch data folder.
   It stores a GitHub token and two transcript lines (`enc1:`) and reads them back (`ku.write.1`).
2. **The new build boots over it.** The real built app is launched over the same folder, with
   the runner's real HOME, so there's no mock keychain. It must log
   `keyring created; credentials moved 1, kept 0; transcripts moved 2 lines in 1 files, kept 0,
   deferred 0` (`ku.move.1`).
3. **What it left opens.** `read-new.ts`, built from this tree, unlocks the same keyring without
   moving anything. The token matches, both lines read back in order, and none are unreadable
   (`ku.read.1`). The key file exists, the credential and every line are `enc2:`
   (`ku.read.2`), and the files changed (`ku.read.3`).
4. **A second launch moves nothing** and changes no byte (`ku.again.1`).
5. **M894:** with the key file removed, a launch logs `keyring missing`, changes no sealed byte
   (`ku.missing.1`), and the window shows the notice with its button (`ku.missing.2`).

The job runs in two legs.

## What was real, and what was not

Run 48625290767 (on 07da3a2, the code this PR merges), **precreate leg: every check passed.**
The old Electron 43.8.7 sealed with the sync call; the new Electron 45.7.0 build unlocked with
the async call, moved everything, and read back the same token and lines.

- **Real:** both Electron builds, the real `safeStorage` calls with no mock-keychain switch, the
  macOS Security framework, a keychain item named `terminal-canvas Safe Storage` /
  `terminal-canvas Key` exactly as Electron makes it, and the real built app's own startup.
- **Not the login keychain:** in the precreate leg the item sits in a keychain the run makes,
  first in the search list and the default. The step pre-creates the item with any-app access
  (`-A`) and adds `unsigned:` to its partition list, which is what a person's "Always Allow"
  grants. Changing the partition list needs the keychain's password, which the runner's login
  keychain does not give out.
- **The as-it-comes leg** (login keychain, nothing pre-made) is an observation and may fail
  without failing the run. In runs 48614212896 and 48623395077, the old build made the item and
  used it with no prompt. The new build's first launch then logged `the keychain has not
  answered in 60 s` and never heard back. The two Electrons are different unsigned binaries,
  so the item trusts only the first one, and the second waits on a prompt that a runner can't
  answer.
- **A first try with `-A` alone** made the old build wait too. That was the partition list:
  an item made by `security` is partitioned to `apple-tool:` only.

## What this means for a person

The bytes move correctly. On a real Mac, the first launch after an update asks the keychain
for the item from a binary the item doesn't trust yet. macOS then shows its "wants to use
your confidential information" prompt. This was already true before M805 for any update of an
unsigned build, since the sync call asked the same way. Until the person answers, M805's
60-second bound applies, as written. This was inferred from the as-it-comes leg; no person
pressed the prompt.

## Owed

- A real-Mac upgrade with a person at the prompt. This is still hand check 12, now with the
  move itself proved.
- `old_ref` defaults to `v6.5.0`. When 6.6.0 ships, the next run should start from the last
  release that still seals with the sync call, which is 6.5.0, so leave it.
