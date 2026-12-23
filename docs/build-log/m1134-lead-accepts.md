# M1134: work the lead planned can be accepted by the room's rule

A live run of M1133 (`scripts/one-lead-live.cjs`) built, tried to break and read its task in 80 seconds, then waited. The lead
had written the planner's "what is true when it is done" as the task's criterion. A criterion is a person's to confirm, and a
rule never accepts work with one open, so a *Go ahead* room could not finish anything its own lead had planned.

- **What a task is done by is told in its words**, *It is done when: …*, for the builder, the breaker and the reader. It is not a
  criterion. A person can still add one to the task, and the rule then waits for them.
- **A model that is listed under both of its names** (`…` and `…[1m]`) is counted once with both amounts.

How the live runs ended, with real agents in the built app on a small repository:

- Before this change, none finished: two waited for a person after three rounds, one was stopped by a request for leave, and one was read clean and never accepted.
- With it, *Let a shopper use a discount code, and show the discount on the receipt*: one task, three agents, accepted and
  merged by the rule at 79 seconds. Nothing was pressed. The repository's tests pass on the merged branch.
- With it, *Keep every sale in a file …, and then print a sales report for one day from it*: two tasks, the second started only
  after the first was merged, both accepted at 271 seconds. One request for leave was answered no, and the agent went another way.

**Limits.** Both runs used a mid-size model and a repository of a few files. In neither did the breaker find anything, so a round
of break and fix that ends accepted has been seen in the suites and not yet live.

Checked by `lead.open.1` and `lead.main.6` in `verify:one-lead`.
