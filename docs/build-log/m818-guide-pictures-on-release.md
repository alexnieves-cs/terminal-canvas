# M818: the guide's pictures are re-taken on every release (GD6)

The user-ready run's lane GD, item GD6.

## Why

The guide and the README show seven pictures of the app, kept in `docs/assets/screens/`.
`docs/assets/CAPTURE.md` had three recipes for re-taking them: the browser demo, the desktop app
with stand-in agents, and one shot-harness scene. A person had to remember to run all three after
a visible change. After a restyle nobody did, so the guide kept showing the old look and nothing
went red.

## What changed

- **`scripts/guide-shots.cjs`** runs the three recipes in the one order that works (`build:web`
  empties `out/web`, which `build:studio` then fills) and copies the shot scene into place. It
  names what it re-takes (`MADE`) and what it leaves alone on purpose (`KEPT`: `approval.png`,
  the last old golden, which no recipe paints). `GUIDE_SHOTS_DRY=1` prints the steps without
  running them. It needs a Mac, like `npm run shot`.
- **`.github/workflows/guide-shots.yml`** runs it on a release pull request, meaning a PR that
  changes `version` in `package.json` (6.4.1 was #193). A PR that touches `package.json` without
  moving the version stops after one step. The job runs on `macos-latest`, uploads the pictures
  as an artifact, and commits whatever changed back to the PR's branch. A fork's branch cannot be
  pushed to, so a fork PR gets only the artifact. `workflow_dispatch` re-takes the pictures on
  any branch.
- **`docs/assets/CAPTURE.md`** says all of this beside the recipes, which are unchanged.

## Why this design, and what it costs

It is the smallest design that puts fresh pictures on the release PR without a hand step. Two
other options were weighed and left out:

- **In `release.yml`.** That runs on the tag, after the release commit, so the pictures would
  land after the release instead of in it. It is also lane IN's file and guards the DMG.
- **A nightly job that opens its own PR.** That adds a PR stream for a picture change nobody
  asked for, and still does not tie the pictures to a release.

The cost: the commit is pushed with `GITHUB_TOKEN`, which by GitHub's design starts no new
workflow run. That is why it cannot loop. It also means the PR's other checks do not run again
on the picture commit. That commit only changes PNGs under `docs/assets/screens/`, and no check
reads them as anything but files that exist.

## The check (plain tier, every PR)

`verify:meta gd6.shots.1` reads the script and the workflow as text and is red when:

- a picture the guide or README shows is on neither of the script's lists, so the refresh would
  skip it;
- the workflow stops running on a `package.json` change;
- the workflow no longer runs the script;
- the workflow stops committing and pushing the pictures.

Watched failing first, twice: with the script and workflow absent (`wired: false`), and with
`onboarding.png` taken off `MADE` (`outside: ["onboarding.png"]`).

## Not proved here

The workflow itself has not run yet. The first release PR runs it on a Mac, and its log and
commit are the proof. The three recipes it calls are the ones CAPTURE.md already documented,
and each has been run by hand before. Run it early with a `workflow_dispatch` on any branch.
