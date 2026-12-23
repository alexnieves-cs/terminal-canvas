# M1110: a room moves its own work on: one agent builds, another breaks it, the first fixes it, a third reads it cold

`src/renderer/one/room/runner.tsx` is always mounted while `labs.oneZoom` is on and draws nothing. It gives
each planned piece of work to its next agent, tells that agent what to do, hears the end of its turn, gathers
the evidence, records it, and gives the work to the next one. What a step means stays in `@shared/rooms`
(M1030), which refuses a step without evidence.

## The files

| File | What it holds |
|---|---|
| `run.ts` | What comes next, for every piece of work, from the facts. `Hands` is everything it touches |
| `hands.ts` | The real hands: the canvas's own verbs and the doors the app already had. No new door |
| `talk.ts` | Whether an agent was told, is working, ended, failed or was cut off, read from its conversation |
| `words.ts` | What each agent is told, and how its verdict is read |
| `facts.ts` | `roomFacts(room)`: what `waitingFor` has to be told. The floor and the lead use the same one |

## Decisions worth knowing

- **Nothing is remembered.** The runner works from the record, the conversations and git, all of which are on
  disk. A message ends with `Handover <task>/<n>.`, which names one go; that is how a reopened app knows an agent
  was told already. An agent the closing cut off is told once to go on.
- **It is written down before it is done.** An agent has the work in the record before its conversation starts.
- **A report is never proof.** The app commits before `built`. "I could not break it" makes the app run every
  named check itself, one at a time, on that exact change. A failing one goes back to the builder as `found`, with
  the end of what it printed.
- **A breaker may leave one thing: a new failing test.** The app commits it. Anything else it leaves, it is asked
  once to put back; if it does not, it counts as a builder from then on, so it cannot check that work again.
- **What an agent wrote is quoted to the next**, every line behind a mark and under a sentence saying it is a
  report. The person's own words are not quoted. The reader is told nothing of what the breaker found.
- **`changed` names somebody only when it can be only one agent.** Nobody wrote since: it was the person.
- **A room's rule answers what it may.** It never answers a question, a high-risk request, or one that names a file
  outside the folder of the work (`AgentRequest.outside`, new). A shell command's own paths are not read: that is
  `approval-risk.ts`'s job.
- **What it cannot do, it says**, in `blocked`, and then waits for the person. A task with no named check stops
  before a breaker is spent on it. A task an older team plan is running is left to that plan.

## How it was tried

- `verify:one-room-runner`: a real repository, the app's own review engine, committer and check runner, and agents
  that are scripts. It covers every ending an agent can have, and closing the app at every step.
- `scripts/one-room-live.cjs`: the built app with the real `claude`, on Linux. It is run by hand, because it
  needs a signed-in CLI and several minutes. What it found is below.

With real agents (Claude Code 2.1.357, its small model, Ann, Bob and Cat, a small Node library, nobody pressing
anything), two runs. In the first, Ann built the task in 23 seconds. Bob broke it (a pattern that took 28 seconds
on 500 spaces, and a number that came back as Infinity) and left a failing test. Ann fixed both, Bob could not
break it again, the app ran `npm test` on that exact change, and Cat was given it to read. In the second the app
was closed twelve seconds into Ann's turn and opened again: Ann went on, and Bob got the work once.

## Not here yet

- Only the workspace that is open moves on, and only while the switch is on.
- An agent a person has taken over is not told apart yet: `held` waits for the screen lane's hook.
- Stopping everything at once, and changing who does what, come with the room's screen.
