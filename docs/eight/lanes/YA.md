# YA: Answer cards (M1230–M1239)

Ask the lead a question at any level and it answers with things you can check: the diff, the run, the cost, the agent, each one a way in.

**First pull request: the answers, with no screen.** A question and what the app has recorded go in, a list of cards comes out.

**Done when**
- "What changed today?", "why did this fail?", "what did this cost?", "who is stuck?", "what is waiting for me?" and "is it safe to accept?"
  each get a card or two made from the record, and a sentence or two around them.
- **Every number and every claim has its source one press away**: the proof, the run's output, the agent's screen. A claim with no source is not made.
- **Common questions are answered from the record with no model**, at once. Only a question that needs judgment goes to the planner, which still
  has no tools, gets facts and never file contents, and may only point at cards that exist.
- An answer grows out of the prompt bar, can be kept in the room, and stays true: a card shows the state now, or says what time it is from.
- When it does not know, it says so and says what would tell it.
- The lead speaks first when it matters: one line above the bar, never more than one at a time, and never the same thing twice.
- Where a name or a file is typed in the bar it is tinted and can be opened. That needs a change in YL's `PromptBar.tsx`: ask YL.

**Watch for**
- The planner and what it may see: read [ZB's brief](ZB.md), *Watch for*. It still holds.
- Costs come from the usage ledger. A backend that reports no cost has none, which is not zero.
- Cards have three forms: use YD's `<Depth>`.
- Left from wave 1: a press that waits on main has no time limit, and a blocked task's reason can still say "Try again" in a stopped room (the limits in m1136's log).
