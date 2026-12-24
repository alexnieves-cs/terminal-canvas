# M1213: a proof reads at a glance, and Accept leads on

- Under the title: what was asked for, where it stands, and in one line how much changed, what the checks said, who tried to break it
  and who read it. What did not happen is said in the same place, with an open circle (`trustOf` in `one/proof/hops.ts`).
- Those lines are about the change in front of you only. A check or a reading of an earlier version does not count.
- After Accept, when another piece of work in the room waits, it stays and offers it: "Next: ...". It is found by the list the phone
  and the menu bar use (`nextIn` in `decide-list.ts`), never a second one.
- When nothing waits, the proof goes back to its room by itself after 0.7 s. It stays when a hook changed files, because that has to be
  read, and when you press or type anything in it meanwhile.

Check: `verify-one-replay-player.cjs`, `one-replay.glance.*`.
