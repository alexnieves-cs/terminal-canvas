# Use your own command

Any program that runs in Terminal runs in a terminal panel: another agent CLI, a script, a
test watcher or a REPL. Save it as a preset and it is one click away from then on.

## Make a preset

1. Press `⌘T` for a shell panel, in the folder you want.
2. Start your command there, with the arguments you want.
3. In the inspector, choose **Save as preset**.

The preset appears in the spawn list and in the palette (`⌘K`). In the first-run setup,
**Add a custom command…** does the same from the start.

## Check that it works

Run the command in Terminal first. If it works there, it works in a panel. Then open
**Environment…** in the palette to see the PATH the app read.

## What the app gives your command

- A real terminal, with its state on the panel's edge, read from the bell and its output.
- Its own worktree for each panel, if you turn on **Spawn … in a fresh worktree** for the preset
  in the palette, and review of what it changed.
- A place in the Needs you list when it rings the bell or goes quiet.

A chat panel, permission requests on the canvas and cost need the app to understand the CLI's
own output, so they are only for the agents named in [Supported agents](agents.md).

## An agent that speaks ACP (preview)

If your agent speaks the Agent Client Protocol (its docs will say so, often as an `--acp` flag),
it can have a chat panel. Turn on **Show more agents in chat (preview)** in Settings, under Labs,
then put the command in **Custom ACP agent command**, for example `my-agent --acp`. The words are
split on spaces, with no quoting. A program that is not a full path is looked up on your login
PATH. Start a chat in a folder and choose **custom ACP agent**. It asks before a tool when the
agent asks, and shows no cost.

## Known limits and fixes

- **"the command was not found".** The program is not on the PATH the app read from your login
  shell. Put PATH changes in `~/.zprofile`, not only in `~/.zshrc`, and reopen the app.

More: [Troubleshooting](troubleshooting.md).
