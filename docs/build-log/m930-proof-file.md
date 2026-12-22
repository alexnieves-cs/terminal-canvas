# M930: the proof file and `tc verify`

Lane PF of the [finish run](../finish/RUN.md). The receipt (M910) lives in the app; this is the copy
that leaves it. The format and the exit codes are in [proof.md](../proof.md).

## What changed

- **`src/shared/proof.ts`**: `proofOf` (receipt to in-toto statement, every string through `outward`),
  `parseProof` (a stranger's file, refused whole when a known field is malformed) and `judgeProof`.
- **`src/main/proof-git.ts`**: `contentTree`, the tree a commit would record, built in a scratch index
  and a scratch object folder. No electron, so the app, `tc` and the Action share it.
- **`tc verify` and `tc proof`** (`src/cli/tc-verify.ts`), neither of which needs the app.
- **The app attaches it in `lane:publish`** (`src/main/proof-attach.ts`): the request may carry a
  `receipt`, and the proof lands in the same commit. `verify` and `proof` are reserved kit spaces.

## Decisions

- **The subject is a git tree, not the review identity.** `ReviewIdentity` (M285) hashes a diff the
  app's own way, against a base only that machine may hold. A tree is something any git can recompute,
  and it survives a rebase or squash that leaves the content alone.
- **The app writes the file at publish and not when a receipt is shown.** A proof file is an untracked
  change, so writing one earlier would move the lane's review identity and make the person's own review
  stale.
- **Main re-reads the lane** before believing a receipt that came from the renderer. Different content is
  `moved`, the answer the publisher already gave.
- **`tc verify` never prints "verified"** and never runs a command it read. Running them is M931's job,
  from a list the base branch keeps.
- **Exit 4 is its own code** so a script can accept "nobody has reviewed it yet" without accepting stale.

## Checks

`verify:proof` (plain node, real git, the real `tc` bundle): `proof.*`, `cli.*`, `app.*`.

## Not done

The pull request button (`review/useLanePublish.ts`, lane DC) has to pass the receipt for the app's own
door to send one: `receipt` on the `lane.publish` request.
