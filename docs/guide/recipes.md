# Recipes

Eight common jobs, start to finish. Each uses only what is in Simple mode unless it says so.

## 1. From a bug to a pull request

1. Press **Start work** (`⌘N`). Describe the bug in one sentence, for example "the export
   button does nothing in Safari", and choose the repository.
2. The app makes a task, a branch and a worktree, and starts the agent there with your sentence.
3. Answer its questions as they come. `⌘J` takes you to it when it needs you.
4. When it is done, open the task's review. Read each file's diff, discard what you do not want,
   and send a comment back if it needs another turn.
5. Press **Mark reviewed**, then **Open pull request…** in the task's view. It shows the plan
   first, then commits the files you reviewed under the task's sentence, pushes the branch and
   opens a pull request with the GitHub CLI (`gh`). The body says what you reviewed and which
   checks the canvas saw run. If `gh` is not signed in, the branch is still pushed and the app
   tells you to run `gh auth login`; if git does not know your name yet, it names the
   `git config --global` lines to run first.

## 2. Two agents on one repository

1. Start the first with **Start work** (`⌘N`).
2. Start the second the same way, with a different sentence. Each task gets its own branch and
   worktree, so the two never edit the same checkout.
3. For an agent without a task, use **Claude in a fresh worktree** from the palette (`⌘K`), or
   turn on **Spawn … in a fresh worktree** for any preset.
4. Review and merge each one on its own. The review shows only what that agent changed.

## 3. Review, then commit

1. Open the review for a task or a panel.
2. **This chat touched** lists the agent's files. **Also changed in this repository** lists the
   rest, so you can tell the two apart.
3. **Discard** any file's change you do not want.
4. Choose **Commit** to commit what is left, from the canvas.

See [Review](review.md).

## 4. A list of tasks overnight

1. Make each task with **Start work**. Each needs a chat panel.
2. Give a task a check, such as your test command, so the morning queue can say **checked**.
3. Choose **Run tonight** in the palette, or run `tc plan "tonight"` in a terminal.
4. Leave the Mac plugged in. In the morning, the queue lists each task with one word: failed,
   decide, checked, review or unchecked. Nothing is merged for you.

See [Overnight](overnight.md).

## 5. A test watcher beside an agent

1. Select the agent's panel, so the watcher runs in its folder. Then choose **Watch…** in the
   palette (`⌘K`) and give it your test command, such as `npm test`.
2. Place the watcher next to the agent's panel. It reruns the command whenever files change,
   so you see the agent break or fix a test as it happens, and a review has a fresh result.

## 6. Hand work from one agent to the next

1. Drag from a port on the first agent's panel edge to an empty spot, and choose what to start
   there.
2. Set the link to **hand off**. The second panel starts when the first one finishes, with the
   first one's output as its context.
3. Use it for "write the code, then review it" or "plan, then build".

## 7. Drive the canvas from Claude Code

Add the app's MCP server to Claude Code once, in Terminal:

```sh
claude mcp add terminal-canvas -- "$HOME/Library/Application Support/Terminal Canvas/bin/tc" mcp
```

1. Keep the app running. In any Claude Code session, ask "what is on my canvas?" or "which
   agents need me?".
2. Ask it to propose a task. It opens **Start work** filled in, and nothing starts until you
   press Start.

Answering permission requests and merging from MCP are off until you turn them on. See
[Use it from another agent](mcp.md), which also has the lines for Codex, Cursor, VS Code and
Gemini CLI.

## 8. Alerts on your phone

1. Install the free [ntfy](https://ntfy.sh) app on your phone and subscribe to a topic name only
   you know.
2. Put the same topic in **Settings → Privacy & export**.
3. Run `tc phone-test` to check it arrives.
4. When an agent starts waiting on you and the Mac has been idle for a few minutes, your phone
   gets the agent's name and its question. The message passes the secret scrubber first.

Answering from the phone is off until you turn on `remote.phoneAnswers`.
