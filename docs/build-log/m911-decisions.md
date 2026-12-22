# M911–M912: Decisions, and Decisions is home

**What.** One page lists what waits on the person and shows, for the picked task, its receipt
(`shared/receipt.ts`): asked, changed, checked on this exact change, cost, still unproven. Accept,
Send back and every answer are pressed there. The app opens on it once there is a task; Sessions,
Command, Review and Orchestrate are rows of the View menu.

**What is easy to get wrong.**

- **Accept lands what was read.** `lane.merge` refuses an uncommitted lane, and most agents leave
  work uncommitted. The page plans past it (`planUncommitted`, dry run only), then at the confirm
  asks `review:identity` again, commits only that content (`review:commit` with `expect`) and merges
  only that commit (`expectHead`). The reading is recorded last, once it landed.
- **The key never answers what was not read.** `⌘↵` is ignored for half a second after the request on
  screen changes, for a held key, for a high-risk request and for a plan.
- **A finished row wears its receipt's verdict.** The queue knows a diff exists, not that a check
  failed, so a green dot from the queue alone would sit on failed work.
- **The queue lets go of a task once it is reviewed.** The page keeps it under "yours to accept"
  until it is merged.
- **Home is asked once**, at the first settings read, and never stored: a page the person chose wins,
  and a task started later does not pull them off the canvas.
- `⌘⇧D` needed `⌘D` (duplicate a shape) to stop ignoring Shift.

**Checks.** `verify:decisions`, `verify:review merge.uncommitted.1`.
