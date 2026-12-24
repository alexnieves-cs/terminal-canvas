# M1212: drag back through how a change was made

On a proof, one slider goes from the empty change to the accepted one. At each stop: the file as it stood, what had just come into
it, who had it, and whether that was building, breaking, fixing or reading. `one/proof/Walk.tsx` draws it, `use-history.ts` reads
the conversations and git, `stops.ts` decides where it stops, `FileSheet.tsx` draws one file.

To look at it with made-up work: `npm run dev:web`, then `/one-proof/?scene=ready|next|hook|accepted|gone|long&theme=dark`.

## Decisions worth knowing

- **A hole is a stop of its own.** Where a command or a person changed a file, it says that the record does not say how, and shows
  what git had at the next hand-over. It is grey on the track and belongs to nobody's go.
- **The break is the high point.** It has a flag on the track that is a button, it is held longest when it plays, and it and the fix
  that answered it lead to each other.
- **A hand-over is compared with the hand-over before it,** so a fix shows all of the fix and not its last edit.
- **It plays in strides.** However much was typed in one go, it goes by in at most 14 stops, and the whole in a little over a minute.
- **With Reduce Motion nothing runs by itself.** Play becomes Next step.
- **Scrubbed as whole files,** so a key that runs over many lines is found, and what is compared is what is shown. A secret that was
  replaced by another therefore reads as no change.
- **Only the lines in view are drawn.** Five thousand edits open in about 0.15 s and drag at the screen's own rate.
- **Without git it still walks:** the recorded lines are shown on their own, and it says why.

Keys: arrows step, Shift and an arrow goes to the next hand-over, Space plays. Check: `verify-one-replay-player.cjs`.
