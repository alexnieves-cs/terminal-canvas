# Concepts in one picture

Five words cover most of the app: workspace, task, panel, worktree, and the two modes.

![A workspace is one canvas. On it, a task groups an agent, a terminal and a review. The agent works in a worktree, a separate checkout on the task's own branch, and your own checkout is left alone.](../assets/screens/concepts.svg)

## Workspace

A workspace is one canvas and everything on it. The app saves it as you go. You can have
several, for example one per client or per repository, and switch between them with
**Manage workspaces…** in the palette (`⌘K`). **Export this canvas…** writes one workspace to a file.

## Task

A task is one piece of work, from intention to reviewed result. It starts as a plain sentence in
**Start work** (`⌘N`). It owns a branch, a worktree, the panels working on it and their review.
Zoomed out, a task is a card with its name and state.

## Panel

A panel is one object on the canvas. A terminal is one kind of panel. Others are a chat with an
agent, a file, a note, a web preview, a picture and a workflow. Every panel moves, resizes,
selects and undoes the same way. Panels can stand alone, outside any task.

A panel's edge shows its state in one colour per state, the same everywhere: working, waiting
for you, idle, done, failed. `⌘J` goes to the next panel that needs you.

## Worktree

A worktree is a second checkout of your repository, in its own folder, on its own branch. Git
supports this directly. Each task gets one, so its agent edits files without touching your own
checkout or another agent's. You review what it changed and commit or merge it when you are
happy. A worktree is not a sandbox: an agent in one can still reach the rest of your Mac. See
[Privacy and security](privacy.md).

## Extras

The app keeps to agents, terminals, the Needs you list, review, tasks and overnight batches.
The World view, tournaments, flowcharts, the night film and fork are extras: each is off until
you turn it on in **Settings → Labs → Extras**, or all at once with **Turn on every extra (Full
mode)**. Nothing you made disappears when you turn one off. See [Extras](full-mode.md).

## What it is not

- There is no project record. A repository, a workspace and a task are three separate things.
- A note is a Markdown file on disk. A sticky or a text label on the canvas is not a note.
