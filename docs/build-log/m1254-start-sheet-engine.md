# M1254: the sheet that starts a task shows the program its agent really runs on

Since M1250 an agent can have a program and a model of its own, and that comes before the task's. *Start task* did not know:
it showed the task's program, judged the task by it, and then another one ran.

- Where the agent has its own, the sheet names it, with its model, judges the task by it, and says it is changed in the profile.
  The picker is closed there, because what it set would not count.
- A conversation the task has already comes before both, because the start goes on in it. The sheet says so.
- In an arrangement only the agent who starts has its own program. The others run on Claude Code, and the sheet says that too.
  Without Claude Code the sheet does not start it, where before it was left half made. A conversation that is there already is given no role,
  so an arrangement around it asks nothing of its program.
- The task keeps its own program: it may be given to another agent later. What the sheet would fall back to is not saved there,
  since nobody saw it.

**Which sides each program may take.** No side is closed in the registry. A verdict is plain text at the end of an answer, and
every program in it gives its answer as text. Those that ask permission may stop for you on the way, and a command of your own
(`acp-custom`) can do whatever it does: nothing is known of it ahead. What the room does is ask once more where a verdict cannot
be read, and then stop with the agent named, so that you can give that side to somebody else.

**Known.** An issue picked in the sheet that has a card already does not bring that card's program along, as before. A supervisor already
on the canvas is borrowed for an arrangement, and the sheet still says the others run on Claude Code. An arrangement an agent asks for
does not pass this sheet, so it can still be left half made without Claude Code.

Checked: `start-own.1` and `start-own.2` in `scripts/verify-first-run.cjs`.
