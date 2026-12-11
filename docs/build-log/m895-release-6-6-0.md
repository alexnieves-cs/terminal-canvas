# M895: 6.6.0

The version bump for 6.6.0, the second release through the release train (M885): `package.json`
and the lock, `docs/release-notes/6.6.0.md`, the date, the CHANGELOG, the README status line
(which now says macOS 13 or later) and `verify:meta version.1`.

**What the 6.5.0 run got wrong.** `guide-shots.yml` (M818) re-takes the guide pictures on any
pull request that changes `version`. That includes the bump PR into `dev`, but also the train's
`release: <v>` PR into `main`, because `main` still has the last release's version. In 6.5.0 it
pushed a second pictures commit (5cc2e64) onto `release/6.5.0`. The push came from `GITHUB_TOKEN`,
so no check ran on it, and `main` was the proven candidate plus a commit nobody tested. Only PNGs
changed, so it was harmless that time, but the train's whole claim is that `main` is the sha the
full harness and the soak passed.

The fix is in the workflow, not the train: the train opens its PR before guide-shots runs, so it
could not refuse a commit that doesn't exist yet. Guide-shots now stops on a PR whose base is
`main`. The bump PR into `dev` has already taken the pictures, and they are in the candidate.
`verify:meta shots.main.1` pins the skip. `docs/releasing.md` says the same.

Nothing owed.
