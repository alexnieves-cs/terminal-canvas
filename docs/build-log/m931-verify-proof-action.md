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
