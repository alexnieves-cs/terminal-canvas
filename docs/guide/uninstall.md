# Uninstall

Removing the app is one step. Removing what it kept on your Mac is a second, separate step, so
you can reinstall later and find your canvas where you left it.

## 1. Quit, and stop agents that outlive the app

Quit Terminal Canvas (`⌘Q`).

If you turned on *Keep agents running after quit* in Settings, those agents are still running in
the app's own tmux server. Stop them with:

```sh
tmux -L terminal-canvas-app kill-server
```

This only touches the app's server. Your own tmux sessions are on a different socket and are left
alone. If the command says there is no server, nothing was running.

## 2. Remove the app

**Installed with Homebrew:**

```sh
brew uninstall --cask terminal-canvas
```

To remove the app **and** everything listed in step 3 at once, use `--zap` instead:

```sh
brew uninstall --zap --cask terminal-canvas
```

**Installed from the download:** drag **Terminal Canvas** from Applications to the Trash.

## 3. Remove its data

Skip this to keep your canvas, settings and history for a later reinstall. To remove them, delete
these:

| Where | What is in it |
|---|---|
| `~/Library/Application Support/Terminal Canvas` | Almost everything: the canvas layout and snapshots, settings, saved credentials (encrypted), agent transcripts, pictures and attachments, task lanes (`worktrees`), kits, the crash log and diagnostics, the `tc` command (`bin/tc`) and the control socket. |
| `~/Library/Preferences/com.alexnieves.terminal-canvas.plist` | Window and system preferences macOS keeps for the app. |
| `~/Library/Saved Application State/com.alexnieves.terminal-canvas.savedState` | What macOS restores when the app reopens. |
| `~/Library/Caches/com.alexnieves.terminal-canvas` and `~/Library/HTTPStorages/com.alexnieves.terminal-canvas` | Caches macOS may create. Either can be missing. |

In a terminal:

```sh
rm -rf ~/Library/Application\ Support/Terminal\ Canvas \
  ~/Library/Preferences/com.alexnieves.terminal-canvas.plist \
  ~/Library/Saved\ Application\ State/com.alexnieves.terminal-canvas.savedState \
  ~/Library/Caches/com.alexnieves.terminal-canvas \
  ~/Library/HTTPStorages/com.alexnieves.terminal-canvas
```

`brew uninstall --zap` removes the same paths.

## 4. Things outside the app's folders

A few things live elsewhere because you, or an agent, put them there. Nothing above removes them.

- **The Keychain item.** Saved credentials are encrypted with a key macOS keeps in your login
  Keychain, named *Terminal Canvas Safe Storage*. Open **Keychain Access**, search for it and
  delete it.
- **Task lanes in your repositories.** A task's lane is a git worktree inside the app's folder.
  After step 3 the repository still lists it. Run `git worktree prune` in that repository to
  forget it. Branches the app made stay until you delete them.
- **`tc` in another tool.** If you added `tc mcp` to Claude Code, remove it with
  `claude mcp remove terminal-canvas`. If you put `tc` on your `PATH` (the app's **Put tc on the
  PATH…** adds two lines to your shell profile, starting `# Added by Terminal Canvas`), take
  those lines out.
- **Agent CLIs and their files.** Claude Code, Codex and the other agents are separate installs
  with their own settings and history (`~/.claude` for Claude Code, for example). Skills you saved
  from the app are in those folders too. Uninstalling Terminal Canvas leaves all of it alone.
- **Temporary attachments** go in your temporary folder (`$TMPDIR/terminal-canvas-attachments`),
  which macOS clears on its own.

## Start fresh without uninstalling

In the palette (`⌘K`), type **Reset app data…**. After you confirm, the app quits, removes
everything step 3 lists, and opens again like a first run, with an empty canvas. It cannot be
undone. Uncommitted changes in a task lane are lost with it, though the lane's branch stays in
your repository. What step 4 lists stays where it is.

To keep a way back, do it by hand instead: quit the app and move
`~/Library/Application Support/Terminal Canvas` to the Trash (or rename it). The next launch starts
like a first run. Put the folder back to return to where you were.

Back to [Install](install.md).
