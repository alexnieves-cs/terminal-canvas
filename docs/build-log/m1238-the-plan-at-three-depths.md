# M1238: a room's plan is at three depths: how far it is, what is left, every task

- The plan uses `one/depth` (M1220) with the plan's own rows, so each task keeps its mark, its line and its button.
- **One line** is the count, and what needs you most. **Short** is what is left: what waits for you first, then what is
  under way, then what comes next. **All of it** is every task, in the order it always had.
- Open, the line over it says the count alone: the task itself stands right under it.
- A plan of up to six tasks, which is as many as one goal makes, begins with all of it, as before. A longer one begins at the
  short form, or the finished tasks and those far off push what needs you out of sight. One task has no depths.
- A task no longer fades in when it is drawn: it would do so again at every change of depth.

What a task counts as is taken from its place in the list (`planStep`), so the list and the depths cannot disagree.

Checks: `lead.plan.1`, `lead.plan.2`.
Not tried: a real trackpad.
