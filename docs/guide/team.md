# Run a team from a goal

Say what should be true when the work is done, and Terminal Canvas drafts a team to get there:
a few agents, the checks that prove their work, and a review at the end. You read the draft and
change it before anything starts. When you run it, the app starts each agent when its turn comes
and stops to ask you when something goes wrong.

## Draft a team

There are two ways in:

- From the palette (`⌘K`), choose **Draft a team for a goal…** and type the goal. The first line
  becomes the task's name. A new task opens on its plan, and the draft starts at once.
- On a task with no plan yet, open the task and its **Plan** side. Type the goal in the box
  that asks *What should be true when this is done?* and press **Draft a team**.

A good goal says what is true at the end, not how to get there. For example: *`tc list` takes a
`--json` flag, with tests for both outputs*.

The draft comes from Claude Code, run once on your Mac with no tools and your repository's
`package.json` scripts and top-level file names as context. It can't edit files or run commands
while it plans. If Claude Code is not installed or not signed in, or it takes more than two
minutes, the app drafts a simpler team itself and says so.

## Read the draft

The team shows as columns, left to right in the order the steps can run. Each step is one of:

- **An agent**, with the brief it will be sent.
- **A check**, a single command such as `npm test` that proves the work. A command that could
  do harm, such as one that deletes files or pushes, is refused in the draft and replaced by the
  task's own check.
- **A review**, always last: you.

A draft is at most four agents. Change any step on the plan as you would by hand. Nothing starts
while it says **This team is a draft**.

## Run it

Press **Run this team**. The caption beside it says how many agents it may start; that is the
number of agents in the draft plus two, so a fix step or two can run without asking.

While it runs, the app:

- starts each agent when the steps it depends on are done, in its own chat on the canvas, and
  sends it its brief;
- runs each check when its turn comes, in the task's lane;
- shows **Running** with **Pause** and **Stop running on its own** above the plan.

It pauses, and says why, when a check fails, an agent stops with an error, a step is cancelled,
a check has no command or no lane to run in, or it has started as many agents as it may. Each
agent that needs you still lights its panel and joins the Needs you list, as any agent does.

When a check fails, **Add a fix step and continue** puts a new agent before that check, asked to
make the check pass and explain what was wrong, and runs the check again after it. That works up to three times on one run.
**Resume** carries on after a pause; at the limit, it allows two more agents.

## When it is done

When every step but the review is done, the run stops and the plan says so. Review each agent's
changes as usual, see [Review](review.md), and merge only what passed its checks.
