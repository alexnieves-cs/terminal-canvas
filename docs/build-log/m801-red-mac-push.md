# M801: a red Mac check on dev files itself

Part of the user-ready run ([RUN.md](../user-ready/RUN.md)), one of the spare numbers kept for
cross-lane extras. It closes a gap [M806](m806-pr-check-on-linux.md) opened.

## Why

Since M806 a pull request's `verify` check runs on a Linux runner and the same job runs on macOS
only for the push to `dev` that follows the merge. A person waits on a pull request's check. Nobody
waits on a push's. On 10 December `verify:review` `publish.1` failed on macOS only (it compared
`/var/...` with git's `/private/var/...`), and the push check on `dev` stayed red across three
merges until someone opened the Actions tab. The nightly reporter ([M860](m860-nightly-red.md))
would have said so within a day; a day is long when ten pull requests merge in an afternoon.

## What changed

- **`.github/scripts/nightly-red.cjs`** takes `--kind push`. It is the same reporter with its own
  label (`dev-red`), title, marker and wording, so a red push never rewrites the night's issue and
  a green push never closes it. The night's behaviour is unchanged; `--kind` defaults to `night`.
- **`verify.yml`** keeps the suites' output (`npm run check 2>&1 | tee verify.log`, under
  `shell: bash`, which is what turns `pipefail` on) and uploads it for a push to `dev`.
- **A `report` job** runs after it for a push to `dev` only, with `issues: write` and nothing
  else:
  - **failure**: open ONE issue labelled `dev-red`, or update the open one and add a comment. The
    body names each failed suite and its check ids and says how to prove a branch on macOS before
    merging (dispatch `verify.yml` on it).
  - **success**: comment "Green again" and close it.
  - **cancelled** (a newer push replaced the run): nothing. The newer run speaks for the branch.
- **`report_test` dispatch input** (`none`, `red`, `green`), the same door `verify-full.yml` has: it
  skips the suites, runs on Ubuntu with a canned log, and reports with a banner saying it is a test.
- The workflow's default permissions are now `contents: read`.
- **`verify:meta` `push-red.1`** pins the three things that fail silently: the pipe runs under
  `shell: bash`, the report is gated to a push to `dev` with `issues: write` on that job alone,
  and it calls the reporter with `--kind push` while the night calls it without.

A pull request shows a skipped `report` job beside its `verify` check. `main` is not reported: it
moves only by a release pull request, whose own checks are watched.

## Testing

Three dispatches of the branch (each under a minute):

1. `red`: the report job opened #237 with `verify:report-test` and `report-test.1` listed, under a
   banner saying it is a test.
2. `red` again: #237 got a "Still red" comment; no second issue.
3. `green`: #237 got "Green again" and was closed as completed. No `nightly-red` issue was touched.

The pull request's own check ran `verify` green on Linux through the new pipe, with `report`
skipped. `node .github/scripts/nightly-red.cjs --self-test` covers both kinds (`red.11` to
`red.13`).

## Owed

A real push to `dev`. The first one after this merged is that proof.
