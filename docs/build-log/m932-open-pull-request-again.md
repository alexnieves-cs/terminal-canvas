# M932: Open pull request, pressed again

Lane PF of the [finish run](../finish/RUN.md). Found by the first-run walk (`verify:first-run:walk` pr.3).

## What was wrong

With `gh` signed out, Open pull request commits the reviewed files with the task's proof file, pushes, and
says to run `gh auth login` and press again. The second press was not possible: the button was disabled as
not reviewed. The proof file was part of the lane by then, so the lane's content hash was no longer the one
the person had marked reviewed. Two older causes had the same effect: a new file hashes differently once it
is committed, and a commit git refused (no `user.name`) left new files staged.

## What changed

- **`src/main/proof-reads.ts`**: per publish, "this exact content hash is that read, plus the proof I wrote".
  Kept in the app's own folder.
- **`attachProof` gives a `settle`**, run after the commit and before the push. It records only when the
  lane without the proof is the tree that was read and the proof holds the bytes the app wrote.
- **The review engine** answers with the read, and leaves the proof out of the rows, on that hash only.
- **A refused commit** unstages the new files it staged.

## Decision

The hash is remembered, not a path skipped. Skipping `.proof/<name>.json` when its bytes match would also
have worked for the proof, but not for new files, and it puts a hole in the one computation every review,
check and rule leans on. With a whole hash there is no place to hide an edit: `retry.hidden.1` tries nine,
each committed and not.
