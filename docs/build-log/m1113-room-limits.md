# M1113: a room that is stopped hands nothing on, and the branch moving on never answers for you

Behind `labs.oneZoom`. After M1111, from what its reviewers and the run's lead found.

- **The branch moving on never answers what waits for you.** `updated` is refused while a task is blocked. The runner
  never recorded one then, and the model now says so too: a room on Go ahead could otherwise have accepted it.
- **In a stopped room the lead gives nobody anything**, begun work included. You still may. A rule's acceptance is asked
  for before the merge (`ruleAccepts` says no in a stopped room), and is recorded afterwards even if you stopped the
  room in between: by then it is a fact.
- **A clash whose files have no name is refused**, and not read as no clash.
- These are asked when something is recorded, and not when a saved room is read: a room from before this keeps its history.
- **The limits in Settings hold in a room.** Main holds every message to the budget, the cap for each agent and the most
  agents at once, whoever sends it. Past the budget the task says so in main's words, and goes on when you raise it
  and try again. An agent that waits for its turn is not called stuck.

Not done: a turn that the budget ends half way reads "was stopped before the work was done". The next try names the budget.

Checks: `handover.updated.2`, `rule.stopped.2`, `one-room.limits.1` and `.2`. The limits themselves are main's, and
`verify:agent-session` has those.

The clash order's first sentence changed here, and the screen of an agent (M1005) knows an order by its first words. It now
knows both wordings, since a chat from before keeps the old one. `view.told.1` went red when the two met.
