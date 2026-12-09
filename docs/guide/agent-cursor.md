# Set up Cursor Agent

Cursor's command-line agent runs in a terminal panel, with its state on the panel's edge.

Checked on 9 December 2026 against Cursor's CLI install page.

## Install

```sh
curl https://cursor.com/install -fsS | bash
```

The installer puts two names for the same program in `~/.local/bin`: `agent`, the current one,
and `cursor-agent`, the older one. The app's **Cursor Agent** preset runs `cursor-agent`.

## Sign in

```sh
agent login
```

It opens your browser. `agent status` says who is signed in. `cursor-agent login` is the same
command under the older name.

## Check that it works

```sh
cursor-agent --version
agent status
```

## What the app gives Cursor Agent

- The **Cursor Agent** preset, once `cursor-agent` is on your PATH.
- A terminal panel whose edge shows working, idle or waiting.
- Its own worktree for each panel, if you turn on **Spawn Cursor Agent in a fresh worktree** in the
  palette.
- Review of what it changed since it started, and a place in the Needs you list.

## Known limits and fixes

- **No chat panel, no permission requests on the canvas, no cost.**
- **The preset is missing.** Put `~/.local/bin` on the PATH in `~/.zprofile` and reopen the app.
- **Only `agent` exists.** If a later installer stops making `cursor-agent`, start `agent` in a
  shell panel and choose **Save as preset** in the inspector.

More: [Troubleshooting](troubleshooting.md), [Supported agents](agents.md).
