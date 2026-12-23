# M1134: work the lead planned can be accepted by the room's rule

A live run of M1133 (`scripts/one-lead-live.cjs`) built, tried to break and read its task in 80 seconds, then waited. The lead
had written the planner's "what is true when it is done" as the task's criterion. A criterion is a person's to confirm, and a
rule never accepts work with one open, so a *Go ahead* room could not finish anything its own lead had planned.

- **What a task is done by is told in its words**, *It is done when: …*, for the builder, the breaker and the reader. It is not a
  criterion. A person can still add one to the task, and the rule then waits for them.
- **A model that is listed under both of its names** (`…` and `…[1m]`) is counted once with both amounts.

How the live runs ended, with real agents in the built app on a small repository, timed from the sentence being sent:

- Before this change, the same goal and model as the first run with it: read clean at 79 seconds and never accepted.
- Three runs before that, two of them known to use a smaller model, never got as far as the rule on any task, so this change
  would not have helped them. One waited after three rounds, one stopped at a request for leave, and in one the last agent
  changed nothing each time it was asked again.
- With it, *Let a shopper use a discount code, and show the discount on the receipt*: one task, three agents, accepted and
  merged by the rule at 69 seconds. Nothing was pressed. The repository's tests pass on the merged branch.
- With it, *Keep every sale in a file …, and then print a sales report for one day from it*: two tasks, the second started only
  after the first was merged, both accepted at 261 seconds. One request for leave was answered no, and the agent went another way.
- With it, a goal a first try was likely to get wrong (read typed prices into exact cents, then split a total so the cents add
  up): two tasks. The breaker found that `Rs.50` was read as 50 paise and left a failing test, the builder fixed it, the breaker
  held it, a third agent read it and the rule merged it. Both tasks accepted at 351 seconds, with nothing pressed.

**Limits.** The runs with it used a mid-size model and a repository of a few files.
A task an older build put on the board keeps its criterion, so a person confirms that one.

Checked by `lead.open.1` and `lead.main.6` in `verify:one-lead`.
