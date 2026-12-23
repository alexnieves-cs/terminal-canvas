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
- **A breaker may leave one thing: a new failing test, in a new file.** The app commits it. A test that was there
  does not count: emptied, it would pass for ever. Nor does anything it committed, an amend included: the message it
  was given names the commit, so this can be seen after a restart too. Anything else it leaves, it is asked once to
  put back; if it does not, it counts as a builder from then on, so it cannot check that work again.
- **Only the verdict that ends the answer counts.** The form it is asked to fill in says "held" and "clean", so
  falling back to an earlier one would turn a spoiled "it is broken" into the best answer there is.
- **The first start is the canvas's `startWork` every time**, until its conversation exists. That verb also prepares the
  folder and says no when that fails, so a retry that merely joined the folder would skip what had refused.
- **What an agent wrote is quoted to the next**, every line behind a mark and under a sentence saying it is a
  report. The person's own words are not quoted. The reader is told nothing of what the breaker found.
- **`changed` names an agent only when it can be only that one.** When nobody has used a tool that could change a
  file since, it was the person. An agent that ran a command could have, so an edit of yours made while a breaker
  runs commands is asked about, and counted as the agent's if it stays. Taking the screen over first avoids that.
- **A room's rule answers what it may.** It never answers a question, a high-risk request, or one that names a place
  outside the folder of the work, pushes, publishes or opens a pull request (`AgentRequest.outside`, new). Every
  place a tool is given is looked at, whatever the tool calls it. The paths inside a shell command are not.
- **Cut last.** What is kept of an agent's words or a check's output is scrubbed before it is cut.
- **Work dropped here and merged elsewhere is merged.** `accepted` by `outside` may follow `dropped`.
- **Folders are handed on committed.** An edit of yours that nobody committed would otherwise look like something the
  next agent left, and its finding would be lost with it.
- **"Never push, never merge" outlives a relaunch.** The CLI forgets a standing order when a conversation is opened
  again, so main gives it back to every conversation a room names (`roomPromptFor`), and the CLI's deny list with it.
- **What it cannot do, it says**, in `blocked`, and then waits for the person. A task with no named check stops
  before a breaker is spent on it. A task an older team plan is running is left to that plan.

## How it was tried

- `verify:one-room-runner`: a real repository, the app's own review engine, committer and check runner, and agents
  that are scripts. It covers every ending an agent can have, and closing the app at every step.
- `scripts/one-room-live.cjs`: the built app with the real `claude`, on Linux. It is run by hand, because it
  needs a signed-in CLI and several minutes. What it found is below.

With real agents: Claude Code 2.1.357 with its small model, Ann, Bob and Cat, a small Node library in a real
repository, the room on *Go ahead*, and nobody pressing anything. Three runs; what
changed in the code after them is what the last reviews asked for, each with a check of its own.

1. **From asked to read, in three and a half minutes, with the app closed in the middle.** Ann built it. The app was
   closed as soon as that was recorded and opened again five seconds later; Bob got the work once. He found that
   `1.5s` had stopped working and left a failing test, which the app committed. Ann fixed it, Bob could not break it
   again, and the app ran `npm test` on that exact change. Cat read it cold and sent it back (a very long number came
   out as Infinity, and a test cited commits). Ann fixed that, Bob tried again, and Cat would keep it.
2. **Stopped after three rounds, as it should.** Bob broke it three times, each time with a failing test and each
   time rightly. The room then waits for the person instead of going round for ever.
3. **The same, with the app closed after the first find.** Ann was given it once and fixed it. The third find was a
   number with 309 decimals, so a breaker is now told that input nobody would ever meet does not count.

Two earlier runs, before the two reviews, stopped part of the way: one after three rounds, one because Bob asked to
delete a folder, which is always the person's to answer. The prompts now say what counts as a fault and ask for no
deleting.

## Not here yet

- The history says a person dispatched the first agent, because that is what `startWork` writes. The verb is the
  canvas lane's.
- Only the workspace that is open moves on, and only while the switch is on.
- An agent a person has taken over is not told apart yet: `held` waits for the screen lane's hook.
- Stopping everything at once, and changing who does what, come with the room's screen.
