# Decisions

Decisions is where the app opens once you have a task. It lists what needs you, and shows
everything it takes to decide the one you pick. Press `⌘⇧D` to go there and back to the canvas.

![The Decisions page: what needs you on the left, one finished task's receipt on the right.](../assets/screens/decisions.png)

## The list

- **Waiting for your answer**: an agent asked for permission, asked a question, or stopped at its
  spending cap.
- **Failed a check**: a check you or the app ran came back red.
- **Finished, yours to accept**: there is a change to look at.
- **Working**, **Not started** and **Accepted** are below, for context. They are never counted.

The row you are reading stays put when something new arrives.

## The receipt

Each task has one page that answers what you would ask about it:

- **Asked for**: your own words, and the list of things it had to do. Tick each one you have
  confirmed.
- **Changed**: every file. Press one to read its changes.
- **Checked**: each command, how it ended, and whether it ran on *this* version of the change. A
  check that passed on an older version says so and does not count.
- **Cost**: what each agent reported spending. An agent that reports nothing says "not reported".
- **Still unproven**: everything that is missing. When this says "Nothing.", the change is proven.

## Accept

**Accept** shows what will be merged, and into which branch, before anything happens. Confirm it
and the task's branch is merged into the branch your repository has open. If something is still
unproven the button reads **Accept anyway**.

What you accept is exactly what you read. If the change moves while you are reading, nothing is
accepted and you see the new version. A merge that conflicts is undone, and your files stay as
they were.

To stop being asked about one kind of change, write a [rule](rules.md).

## Send back

**Send back** writes to the agent that did the work. Your words go first, with the failed checks,
the open comments and the unconfirmed points added. You can read the whole message before it goes.

## Keys

| Keys | What it does |
|---|---|
| `⌘↵` | Allow this once, or accept. Accept shows its plan first; press again to confirm. |
| `⌘]` | The next decision |
| `↑` `↓` | Move through the list |

`⌘↵` never approves a risky request or a plan. Those need a press on the button.

## The other pages

Sessions, Command, Review and Orchestrate are in the **View** menu.
