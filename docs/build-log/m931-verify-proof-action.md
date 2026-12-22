# M931: the GitHub Action that reruns checks

Lane PF of the [finish run](../finish/RUN.md). M930 made a file that travels and says plainly that it can
be faked. This is the part that does not take its word. How to use it, what it defends against and what
it cannot do are in [proof.md](../proof.md#the-github-action).

## What changed

- **`src/cli/proof-policy.ts`**: the trusted list's parser, `decide`, and the summary. Pure.
- **`src/cli/proof-action.ts`**: reads the event and the git objects, runs the checks, writes the answer.
- **`.github/actions/verify-proof/`**: `action.yml` and `index.cjs`, the committed bundle
  (`scripts/build-proof-action.cjs`).
- **`.github/workflows/proof.yml`**: this repository's own use, on a pull request that changes `.proof/`.

## Decisions

- **The list lives on the base branch**, in `.github/proof-checks.json`, read from the event's base
  commit. The first pull request that adds a list therefore cannot pass by it, and is told why.
- **`definedBy`**, because "run `npm run check`" is a trusted sentence about an untrusted script.
- **A stale file is a note, not a failure** (unless `require-proof`): a person pushing one more fix has not
  done anything wrong, and the rerun is the better evidence.
- **It refuses rather than warns** on `pull_request_target`, on a checkout holding a token, and on a
  checkout that is not the head commit. A warning in a green log is read by nobody.

## Not done, on purpose

Not published to the Marketplace, not a required check. The Action's own answer is not signed;
`actions/attest` on its `file` output would do that and needs `id-token: write`, which this job should
not hold while it runs a stranger's code.

## Tried on this repository

Two pull requests against the finish branch, one lying and one not.

- **[#268](https://github.com/alexnieves-cs/terminal-canvas/pull/268), a forged file.** It planted a type
  error, rewrote `.github/proof-checks.json` to run `true`, and carried a proof file written by hand that
  claimed `npm run check` passed on exactly that content. `tc verify` said the file holds (exit 0) and
  that it is a record, not a signature, which is all a file can say about itself. The Action used the base
  branch's list, reran the check, and
  [refused it](https://github.com/alexnieves-cs/terminal-canvas/actions/runs/50936217669/job/157240655457):
  "failed (exit 1); the file said it passed". Its second claim, `npm run verify`, was shown as only
  witnessed. Closed unmerged.
- **The pull request that added this section, an honest file.** `tc proof -- npm run check` wrote
  `.proof/m931-trials.json` in the Linux container, and the Action reran the same check on its own runner.
  Its `proof` check is the answer.
