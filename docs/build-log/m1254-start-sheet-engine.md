# M1254: the sheet that starts a task shows the program its agent really runs on

Since M1250 an agent can have a program and a model of its own, and that comes before the task's. *Start task* did not know:
it showed the task's program, judged the task by it, and then another one ran.

- Where the agent has its own, the sheet names it, with its model, judges the task by it, and says it is changed in the profile.
  The picker is closed there, because what it set would not count.
- The task keeps its own program. It may be given to another agent later.
- After Undo an agent has no program of its own again, and the picker is open.

**Which sides each program may take.** All of them, as far as this can be known without being signed in. A verdict is plain text
at the end of an answer, and every program in the registry gives its answer as text; each may write in the lane and run checks
there. So no side is closed in the registry. What the room does is ask once more where a verdict cannot be read, and then stop
with the agent named, so that you can give that side to somebody else.

Checked: `start-own.1` in `scripts/verify-first-run.cjs`.
