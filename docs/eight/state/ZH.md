# ZH: the room and handing over

**Done**
- M1110: the runner, with no screen. `docs/build-log/m1110-room-runner.md`.
- M1111: stop, go on, hand over, send back; work that falls behind is brought up to date. `docs/build-log/m1111-room-hands.md`.
- M1112: the room's screen. `docs/build-log/m1112-room-screen.md`.
- M1113: a stopped room hands nothing on, and the branch moving on never answers for you. `docs/build-log/m1113-room-limits.md`.

**Next**
- Drive the room in the built app, with real agents again. So far this part was driven in the practice room.

**Small follow-ups**
- `one/floor/facts.ts` says "changed the same lines" of every clash. It can also be a file one side removed or turned
  into a folder. ZP fixes the same words in `one/proof/hops.ts`.
- What a limit says in a room is main's sentence (`agent-handlers.ts`, `capSentence`). It ends "or start a new canvas", and
  names some settings by their id and not as Settings shows them.
- A turn the budget ends half way reads "was stopped before the work was done". The next try names the budget.
- An agent's screen shows the raw verdict it ends with (`{"verdict":"held",...}`). It should read as a sentence.
- The first builder gets no notes from the room. After Stop from the keyboard, focus is nowhere. At 820 px the second row of screens is cut.
- Not seen when a lane is brought up to date: marks in a clashed file that was then renamed, a file with only `=======`
  left, a rebase by hand with the marks in, and marks that only the repository's own merge driver would have made.
- A formatter that takes back spacing, when that was all the other branch changed there, is refused by name.
- If main stops ignoring its hooks folder, git's refusal names a file main does not have.
- A hook that deletes the temporary checkout's `.git`, or puts it on a branch, is not looked for before that checkout is reset.
- Hooks that need `node_modules` say no in the temporary checkout. Merging by hand is offered.

**For other lanes**
- `roomFacts(room)` in `src/renderer/one/room/facts.ts` is what `waitingFor` takes. Do not build a second one.
- `src/renderer/one/room/acts.ts` has `giveTo` and `unblock`, for the lead. A card in the room opens the proof.
- `HandoverEvent` has a new kind, `updated`: the branch it goes into was brought in. `floor/facts.ts` and `proof/hops.ts` each say it in one line.

**Blocked**
- Nothing.
