# M870: issue intake (FB4)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane FB). The launch will bring issues
faster than anyone reads them, so they should arrive labelled and with the two facts every bug
report needs.

## What changed

- **`.github/workflows/issue-intake.yml`** runs on a new, edited or reopened issue and on a new
  comment. It labels the issue by the form it came from: `bug`, `enhancement` or `feedback`. The
  forms already listed those labels, but `feedback` did not exist in the repo, and GitHub drops a
  form's label silently when the label is missing. The scripts now create every label they use.
- **A bug report without versions** gets one reply asking for the Terminal Canvas and macOS
  versions, and the `needs-info` label. A hidden marker in the reply means it is never sent twice.
  When the author edits the issue or comments with both versions, `needs-info` comes off; a
  `needs-info` a maintainer added for some other reason is left alone.
- **`.github/workflows/known-issues.yml`** keeps ONE open issue titled "Known issues" (label
  `known-issues-list`) listing every open issue labelled `known-issue`. Adding or removing that label,
  or closing such an issue, rewrites the list within a minute; a daily run catches anything missed.
  It tries to pin the issue and carries on if the token is not allowed to.
- **`SUPPORT.md`** points to the guide, the FAQ (the guide's troubleshooting answers until GD2's
  page lands), the Known issues list, the demo and the three forms. GitHub links it from the new
  issue page. The issue chooser (`ISSUE_TEMPLATE/config.yml`) gained a Known issues link.

## How it is built, and why

- Plain Node in `.github/scripts/` (with a 30-line REST client in `lib/github.cjs`), not
  `actions/github-script` or a marketplace action. Issue text is written by anyone, so it reaches
  only a script that reads the event file, never a `${{ }}` expansion in a shell line. The same file
  runs in a cloud session, which is how it was tested.
- Each script has `--self-test` (offline, run first in each workflow) and `--dry-run` (reads the real
  repo, prints the writes). The intake self-test also reads the three issue forms, so renaming a
  form field without updating the script is red.
- Permissions are `{}` at the top and `contents: read` plus `issues: write` on the one job. The only
  token is `GITHUB_TOKEN`; checkout keeps no credentials.

## Testing

- Both self-tests pass (`node .github/scripts/issue-intake.cjs --self-test`, same for
  `known-issues.cjs`).
- From a cloud session, with `TC_GH_CLI=1` (calls go through `gh`): the labels were created, the
  Known issues issue is #142, and a test bug report without versions (#144, closed) went through the
  whole path: labelled `bug`, asked once with `needs-info`, a second run did nothing, and the author's
  comment with both versions took `needs-info` off.
- That run also found a real race: a label query can miss an issue made seconds earlier, so a second
  run made a duplicate list (#143). The script now asks again before creating and closes any
  duplicate it finds; the next run closed #143.
- Pinning goes through GraphQL, which a cloud session cannot reach. The workflow tries it with its
  own token and logs a refusal without failing. If it stays unpinned, pinning #142 by hand is one click.

## Owed

- **These run from the default branch.** An `issues` or `issue_comment` workflow, and a
  `workflow_dispatch`, always uses the copy of the file on the default branch. Until `dev` is merged
  into `main` (or `dev` becomes the default branch, which M761 left to Alex), the workflows are on
  `dev` and do nothing. No action is needed beyond the next dev to main merge.
- When GD2's troubleshooting page lands, `SUPPORT.md` should link it beside the FAQ.
