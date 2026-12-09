# M860: a red night files itself (RL1)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane RL). Since M727 the whole harness
runs only at night (`verify-full.yml`) and blocks nothing, so a red night was only seen if someone
opened the Actions tab. The plan's test: no red night goes unseen for a day.

## What changed

- **`verify-full.yml`** keeps the harness's output (`npm run verify 2>&1 | tee verify.log`; Actions'
  bash runs with `pipefail`, so the exit code survives) and uploads it as an artifact.
- **A `report` job** runs after it, on the schedule only, with `issues: write` and nothing else. It
  calls `.github/scripts/nightly-red.cjs` with the verify job's result:
  - **failure**: open ONE issue labelled `nightly-red`, or, if one is open, rewrite its body and add a
    comment for this night. The body lists each failed suite with its failing check ids, read from
    the `=== <suite> — FAILED` blocks `scripts/verify-all.cjs` prints. A suite that hung says
    "a hang, not a failed check"; a red run with no failed suite says it broke in setup.
  - **success**: comment "Green again" and close it.
  - **cancelled or skipped**: nothing.
- **`report_test` dispatch input** (`none`, `red`, `green`). It skips the harness, runs on Ubuntu with
  a canned log, and reports, with a banner in the issue saying it is a test. That is how this was
  tested, and how to check the reporter again after changing it.
- The workflow's default permissions are now `contents: read`.

The parser is pinned to verify-all.cjs's header line by the self-test (`red.9`), so a change to
that line goes red in the report job's first step instead of producing an empty issue.

## Testing

Three dispatches of the branch (each about two minutes):

1. `red`: the report job opened #148 with `verify:report-test` and `report-test.1` listed.
2. `red` again: #148 was updated with a "Still red" comment; no second issue.
3. `green`: #148 got "Green again" and was closed as completed.

`node .github/scripts/nightly-red.cjs --self-test` covers the log parsing (both FAIL forms, hangs,
setup failures, stray FAIL lines outside a failed block) and the Markdown escaping.

## Owed

A `schedule` trigger runs the DEFAULT branch's copy of the workflow (the night then checks out
`dev`). The report job therefore starts filing on the first night after `dev` is merged into
`main`, or after `dev` becomes the default branch. Nothing else is needed.
