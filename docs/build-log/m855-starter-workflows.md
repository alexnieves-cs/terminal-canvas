# M855: six starter workflows, shipped as data (WF5)

The user-ready run's lane WF, item WF5. The app shipped one built-in workflow (M80's "review this
repository"), so a new person's palette had one shape of work to start from, and the other shapes
the guide's recipes describe had to be built by hand first.

## What changed

Six starters in `src/shared/starter-workflows/starters.json`, in exactly the shape a saved template
has in the layout file, joined to `BUILT_IN_TEMPLATES` after the review template (whose place as the
first entry the canvas's default workflow object reads):

| Id | Name | Panels | Asks for |
|---|---|---|---|
| `starter-bug-fix` | fix a bug, test first | an agent told to write the failing test first and never change it to pass; a terminal showing `git status` and the last commits | the bug |
| `starter-second-review` | a second agent reviews | an author agent; a reviewer agent that reads `git diff` and edits nothing, handed the author's output when its turn ends (`idle`) | the task |
| `starter-overnight-list` | work through a list overnight | an agent that takes a file's tasks one line at a time, notes each result and commits nothing; a terminal showing what changed | the list file |
| `starter-dependency-update` | update a dependency | an agent that reads the changelog first and runs the tests; a terminal with the manifest and lockfile diff | the package |
| `starter-docs-sweep` | sweep the docs | an agent that checks the README and docs against the code and changes only documentation; a terminal with the `*.md` diff | nothing more |
| `starter-pr-review` | review a pull request | an agent that reads `gh pr view` and `gh pr diff`, says whether it would approve and posts nothing; a terminal with `gh pr status` (or the last commits without `gh`) | the pull request |

Each asks for `{{repository}}` and at most one more blank, through the spawn sheet that every
template already uses. Each chat's first message lands in its composer and is never sent: the person
presses Send. Each terminal only READS the repository. Because they are built-ins they cannot be
deleted, and every template door lists them: **New from …** and **Open … as a workflow** in the
palette, and the workflow panel.

Data, not code: a new starter is a JSON entry a person reads in a diff. It is not passed through
`parseTemplates` at load, because the layout reader imports `templates.ts` and calling it while that
module is still loading is a cycle that reads `undefined` at boot; the check runs every entry
through the reader instead.

## The checks (plain tier, every PR, `verify:workflow-fit`)

- `wf5.data.1` the file holds the six, the layout file's own template reader keeps every one whole
  with no warning, they are built-ins after the review template with unique ids, and no copy holds
  an em dash.
- `wf5.palette.1` each starter is two enabled palette rows (no refusal with no presets and Claude
  available), and running them opens the spawn sheet and the workflow for that id.
- `wf5.fake.1` each starter runs against the first-run walk's fake Claude Code
  (`scripts/fixtures/first-run/bin/claude`): in a fresh git repository, blanks filled, every chat
  node's first message is sent through the headless stream-json door and answered with a turn, and
  every terminal node's command exits 0.

Watched failing first: all three were red before the data was joined.

What this does not prove: the handoff from author to reviewer in a live canvas. That is M41's
handoff, checked in the Electron tier (`verify:panels` handoff.*), and the nightly run covers it.

Built during the launch freeze and held in draft #204; merged on 10 Dec when the freeze was lifted.
