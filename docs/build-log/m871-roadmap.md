# M871: a public roadmap and ten starter issues (FB9)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane FB). The plan's test: a public
roadmap built from the milestones, linked from the README, and ten starter issues for contributors.

## What changed

- **`docs/roadmap.md`**, written by **`scripts/roadmap.cjs`** (`npm run roadmap`) from three files
  that are already the record: the plan's wave table and lane names (`docs/user-ready/PLAN.md`), each
  item's words and status (`docs/build-log/m800-m889-ledger.md`), and the twelve newest done rows of
  `docs/milestones.md`. Per wave it shows in progress, planned, held and done, with the PR link once
  there is one. Older milestone rows contain em dashes; they become commas on the page.
- **`.github/workflows/roadmap.yml`** reruns it on every push to `dev` that changes one of those
  files, and commits `docs/roadmap.md` if it changed. A commit made with `GITHUB_TOKEN` starts no
  workflow, so it cannot loop, and it only ever touches that one file. No lane has to remember to
  regenerate it, which is why there is no staleness check in `verify:meta` (`--check` exists for a
  hand run).
- **README**: a "What comes next" row in the docs table, and the good first issues next to
  CONTRIBUTING. The verification paragraph said the nightly runs on main; it runs on `dev` since M761.
- **Ten issues labelled `good first issue`**, each small, with the files and the command to run:
  #154 (`panels-split.2` fails in a shallow clone, found while building M870), #155 and #156 (em
  dashes in about 60 main-process strings, split so two people can work), #157 and #158 (Amp and
  OpenCode are on npm, which would put them under the M842 drift watch), #159 (Cursor's CLI may now
  be `agent`), #160 (the 6.4.0 upgrade fixture once tagged), #161 (the FAQ's report answer), #162 (a
  nightly badge) and #163 (an `intel` label in issue intake). The three that change what the app
  installs or runs say they land after the launch.

## Not done here

The website has no roadmap page: `scripts/build-site.cjs` is the website lane's, under the SITE lock.
Adding `docs/roadmap.md` to the site's pages is a one-row change for that lane.
