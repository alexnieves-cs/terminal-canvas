# M1052: the milestone table and the status page build themselves

A pull request brings its log, `docs/build-log/m<number>-<slug>.md`, and no row. The log's first line must be
`# M<number>: what it did`; that sentence becomes the row. Rows before M1000 stay as they were written.

`scripts/eight/tables.cjs` builds the rows from M1000 on and `docs/eight/STATUS.md`, one line per lane from
`docs/eight/state/<lane>.md`. The `roadmap` workflow runs it on `dev` whenever a log or a state file lands, and
starts again from the newest `dev` when another merge gets in first.

A state file has a **Done** and a **Next** list, and a **Blocked** one when something is. `verify:eight-line` fails on the pull request
when a log or a state file could not be built from, when two logs claim one number, and when a number is in no
lane's range. `milestones.1` still pins every row to a log, and every older log to a row.

**Not tested before the merge:** the workflow itself, which only runs on `dev`.
