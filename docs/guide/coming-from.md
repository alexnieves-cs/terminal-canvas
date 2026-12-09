# Coming from tmux, a terminal or another agent manager

What you already do has a place here. This page maps the habits you bring to what the app calls
them.

## From a plain terminal

| You did | Here |
|---|---|
| A new tab or window | A shell panel, `⌘T` |
| `cd` into the repo, then start the agent | **Start work** (`⌘N`): a sentence and a folder |
| Arrange windows by hand | Drag panels on the canvas. `⌘0` fits everything |
| Switch tabs to see who is waiting | `⌘J` goes to the next agent that needs you |
| `git diff` in another tab | The review panel shows what one agent changed |
| `Cmd+F` in scrollback | `⌘K` searches panels, and terminal output if *Keep recent output on disk* is on |

A terminal panel is a real terminal. Your shell, prompt, aliases and key bindings work as they
do in Terminal. Plain keys always go to the terminal; the app's shortcuts all use `⌘`.

## From tmux

| tmux | Here |
|---|---|
| A session that outlives the window | The same: with tmux installed, the app runs each terminal in a tmux session, so it survives a reload, and with *Keep agents running after quit* it survives quitting |
| Sessions you already have running | On an empty canvas the app offers to place the ones with an agent in them: "1 agent is already running in your tmux". **Put them on the canvas** opens each as a panel attached to its session. Closing the panel detaches, and the session keeps running |
| Panes and splits | Panels on a canvas. Arrange them freely, or zoom out with `⌘3` |
| `prefix` + arrow to change pane | `⌘←` `⌘→` `⌘↑` `⌘↓` |
| `synchronize-panes` | **Broadcast input to …** in the palette, with several panels selected |
| `tmux ls` | **Sessions** (`⌘⇧S`): every agent and its state, grouped by task |

The app runs its own tmux server on a socket of its own, so it never resizes or ends your own
sessions. The ones you place on the canvas stay yours.

## From another agent manager

If you used a tool that runs several agents side by side (Conductor, Claude Squad, Vibe Kanban
or similar), most ideas carry over:

| Elsewhere | Here |
|---|---|
| A workspace or session per agent, on its own branch | A task: **Start work** makes the branch and a worktree for it |
| A diff view per agent | Review, which shows only what that agent changed since it started |
| A list of agents waiting for you | The Needs you list, `⌘J`, and the dock count |
| A kanban board of tasks | Zoom out (`⌘2` or `⌘3`): each task is a card with its state |
| Running tasks while you are away | [Overnight](overnight.md) batches, with a morning queue |
| An agent that drives the tool | `tc mcp`, an MCP server any agent can use. See [Use it from another agent](mcp.md) |

Two differences to know:

- **Nothing merges by itself.** Every result goes through review first.
- **No account and no cloud.** Everything runs on your Mac with the agent CLIs you already have.

For a tool-by-tool view, see [Comparison](compare.md). For the words used here, see
[Concepts in one picture](concepts.md).
