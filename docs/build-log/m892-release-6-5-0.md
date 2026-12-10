# M892: 6.5.0

The first release through the release train (M885). This pull request is the version bump: the
version in `package.json` and the lock, `docs/release-notes/6.5.0.md`, the date, the CHANGELOG,
the README status line and `verify:meta version.1`. Only the version string and docs change, so
there's no code here that the candidate's runs wouldn't already cover.

The order, from `docs/releasing.md`: this merges to `dev`, and dev's head after it (the roadmap
job may add a docs commit on top) is the candidate. `verify-full` and the soak run on that sha.
`release-train.yml` is dispatched with it and opens `release: 6.5.0` into `main`, which is merged
with a merge commit. Then `release.yml` cuts it from `main`.

An earlier candidate, d09aeb0, had green full and soak runs but still said 6.4.1. A release is
built from the version `package.json` names, so the bump has to be in the candidate itself.

Nothing owed.
