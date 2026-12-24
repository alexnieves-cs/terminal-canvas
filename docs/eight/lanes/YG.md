# YG: Agents and plans (M1250–M1259)

Who works here, on what model, and how much of your plan is left.

**First pull request: a room of mixed agents, with no screen.** Claude builds, Codex breaks, something else reads, chosen per agent, kept with the agent,
through the backend registry. A check with fake backends, and one live run with whatever is signed in.

**Done when**
- Every agent has a profile you open from its shape anywhere: name, what it is good at (from its record, not made up), its model, its rooms, what it
  is doing, what it has cost, its last pieces of work and how often they held the first time.
- Changing its model takes effect with its next piece of work, says so, and can be undone.
- **The lead can choose:** a cheaper model for small work, a different maker for the breaker, said in one line with the reason. You can fix one for good.
- **Plan use is shown only where the service reports it**, with the time it is from. Where it does not, the app says that. It never estimates.
- Near a limit, the room says what it will do and does it: slow down, change model where you allowed it, or wait and start again when the window opens.
- A backend that is not installed or signed in is said before work is given to it, with the way to fix it.

**Watch for**
- `agent-backends.ts` is the one table everybody reads, and `agent-support.ts` says what each can do. No is-it-codex switches.
- Choosing a model is the lead's move (YA) and slowing down is the runner's (YM). You make the judgment and the facts; ask each for the one call.
- A breaker or a reader that cannot say its verdict in the room's form cannot have that side. Work out what each backend can really do.
- Look the current command lines and model names up; do not trust memory. No model name is written into the code where a list can be asked for.
