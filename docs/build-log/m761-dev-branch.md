# M761: a dev branch for the work, main for what ships

Alex asked (2026-12-09) for main plus a dev branch, so that day-to-day work changes dev and main
only changes when he merges dev into it, which is what updates the real thing.

- **`dev`** takes every pull request (Claude threads and Dependabot alike).
- **`main`** moves only by a `dev` → `main` pull request. Releases (`release.yml`), the Homebrew
  cask and Pages all build from `main`, as before.
- `verify.yml` and `host.yml` run on pushes to `dev` too. `pages.yml` keeps its push trigger on main only (it deploys what ships), and still builds on every PR.
- `verify-full.yml`'s nightly run checks out `dev`: a schedule always starts on the default branch,
  and if that is main, which moves only on a dev merge, the night would test yesterday's release.
- After a release, `release.yml` merges `main` back into `dev`, so the cask commit it pushes to
  main doesn't come back as a difference on the next dev → main merge.
- `verify:meta branches.1` pins the three branch rules (dev push runs the check, nightly on dev,
  Dependabot targets dev).

**Owed by Alex (repo settings, which a cloud session can't change):** make `dev` the default
branch, so new PRs open against it, and optionally protect `main` so it only changes through a pull request.
