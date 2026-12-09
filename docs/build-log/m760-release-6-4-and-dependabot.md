# M760: 6.4.0 and Dependabot

From the 2026-12-09 step-back review (top 10 to-dos, items 1 and 8).

**6.4.0.** Eleven commits reached `main` after the 6.3.0 build (#108, #119, #121, #123–#125,
#127–#130), and the README described `main`, so a launch user would have downloaded an older app
than the one they read about. `package.json`, the README status line and `verify:meta version.1`
move to 6.4.0 together; notes in `docs/release-notes/6.4.0.md`. The release itself is cut by
dispatching `release.yml` with `release: true` from `main`, which also bumps the Homebrew cask.

**Dependabot.** There was no `.github/dependabot.yml`. Weekly on Mondays, minor and patch npm
updates grouped into one PR and Actions into another; majors arrive one by one.

Nothing owed.
