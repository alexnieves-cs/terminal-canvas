# M1004: a practice room you can open from a link

The new window needs a Mac, a repository, a signed-in agent and several minutes before a room
shows anything. `src/web/try` is the same window over a main process that is played: three
practice agents to a room, folders and git kept in memory, and checks that end the way each
story says. Everything above the bridge is the app's own code, so what a person tries there is
the lead, the runner, the rules, the camera and the proof, and not a copy of them.

- **An agent reads its orders.** `practice.ts` knows what it was asked by the opening words of
  the runner's order (`one/room/words.ts`), as a real agent does, and answers with the same
  verdicts. Reword an order and the practice agent stops understanding it: `practice.orders.1`
  builds the real orders and carries out every story with them.
- **The stories** (`stories.ts`) are for a small recipe site. One is found broken and fixed,
  one asks for permission, two wait for each other. A sentence no story fits still gets one task.
- **It opens at work.** Two rooms are seeded through `openRoom`, one that decides by itself and
  one that asks, so there is something to look at before a word is typed.
- **It is not on the website.** `TC_TRY=1 npx vite build --config vite.web.config.ts` writes
  `out/try`; the plain build does not name it (`practice.site.1`).
- `installFakeBridge` takes `over`, whole doors to use in place of its own, and `canvas`, a
  change to the canvas it opens with. The demo passes neither.

Seen while driving it: with several agents writing at once the canvas under the new window draws
again about thirty times a second, and React's development build says "Maximum update depth
exceeded" once. It is not a loop, the count falls when the agents stop. For the speed lane.
