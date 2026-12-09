# Full mode

The app opens in **Simple** mode: the canvas, agents, terminals, the Needs you list, review,
tasks and overnight. **Full** mode adds the surfaces that are a lot to take in on day one.

Switch between them in **Settings → Mode**, or from the **View** menu. Nothing you made in Full
disappears in Simple: a tournament that is running keeps its controls, and a shape already on the
canvas keeps its own. Only the doors that start a new one are hidden.

Each Full feature also has its own switch in Settings, so you can stay in Full and put one away.

## World

`⌘⇧W` opens the World: the same tasks and agents in 3D, with each agent's state on it, and a
catch-up of what happened while you were away. **View in World** on a panel opens it there.
It needs WebGL; without it, the World says so instead of opening.

## Tournaments

Select a work card and choose **Task: run as a tournament** in the palette. The same task goes to
several agents at once, each in its own worktree. The task's check decides who can win; you
pick the winner, which keeps that agent's lane and closes the other chats. **Task: run as a
tournament with chosen agents…** lets you name two to six, for example
`claude:opus claude:sonnet codex`.

## Flowcharts

Shapes you can draw, label and connect on the canvas. **Import a Mermaid flowchart…** turns a
`.mmd` or `.md` file into shapes you can edit. Nothing in the file runs.

## The night film

**Last night** on the morning queue renders the night as a 60-second film. See
[Overnight](overnight.md#the-night-as-a-film).

## Fork from a turn

Turn on **Snapshot each agent turn** in Settings. Each finished turn of an agent in a git
repository is then kept as a hidden snapshot (never a branch). **Replay this conversation…**
on a chat, then **Branch from here**, starts a new worktree and a new conversation from that
turn, placed beside the original. A chat answer also offers **fork from here**.

Forking resumes Claude Code from a copy of its conversation. That resume has not yet been
confirmed by hand on a real Mac, so treat it as experimental. If the copy can't be resumed, the
fork's first message says so and starts a new conversation.
