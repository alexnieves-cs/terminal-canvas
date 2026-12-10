# Troubleshooting

Find the sentence the app showed you, then read its cause and fix. Each heading is the app's
own words, so the search in your browser (`⌘F`) finds it. Where a sentence names a CLI or a
folder, the heading shows `…` in its place.

The app reads your PATH from your login shell **once, at launch**. Many fixes below end with
"reopen the app" for that reason.

## First-run setup

### "… is installed. Your first message checks sign-in."

Not a problem. The app found the CLI and cannot tell from outside whether you are signed in.
Your first message will say so in the CLI's own words.

### "No sign-in found. Run this once in a terminal and follow its sign-in, then Check again."

The CLI is installed, but the app found no sign of a sign-in in the places that CLI is known to
keep one. Choose **Sign in** on that row: it opens the CLI's sign-in line in a terminal panel on
the canvas, and setup steps aside while you finish there. Then choose **Back to setup**, which
checks again. You can also paste the line shown under the row into Terminal yourself and choose
**Check again**.
The switch still works: this is advice, because a CLI can keep its sign-in somewhere the app does
not look. The setup page for each agent says where: [Claude Code](agent-claude-code.md),
[Codex](agent-codex.md), [Gemini CLI](agent-gemini.md).

### "Install … using its setup guide, then choose Check again."

The CLI was not found on your login PATH. Install it with the line under the row or from its
setup page, then choose **Check again**. If you installed it a moment ago, quit and reopen the
app.

### "Paste this in a terminal to install it, then Check again."

The same, with the install line beside it. Copy it into Terminal.

### "Discovery has not answered yet. Choose Check again, or continue and set agents up later."

The app asked your login shell for its PATH and it has not answered. That is not the same as
"not installed". Choose **Check again**. If it keeps happening, see
[The Environment report](#the-environment-report).

### "No agent found yet. Install one with a line below, or continue with a plain shell."

None of the agent CLIs the app knows were found. Install one ([Claude Code](agent-claude-code.md)
is the one the app knows best), or continue: a plain shell always works.

### "Sessions end when you quit, until tmux is installed."

Without tmux, closing the app ends every terminal in it. Install it with `brew install tmux` and
reopen the app. With it, terminals survive a reload, and with *Keep agents running after quit*
in Settings they survive quitting too.

### "Whether sessions survive quit is unknown until tmux answers."

The app asked for tmux and has not had an answer yet. Wait a moment, or reopen the app.

## Starting work

### "Claude Code discovery has not answered yet; choose Check again"

Start work uses Claude Code, and the app has not finished looking for it. Choose
**Check again**.

### "no conversation engine has been discovered. Install Claude Code, then Check again"

Start work needs an agent that holds a conversation, and none was found. Install
[Claude Code](agent-claude-code.md) or [Codex](agent-codex.md), then choose **Check again**.

### "… is not a git repository. A task works on its own branch, so it needs one"

Start work makes a branch and a worktree, and a folder that is not a repository has neither.
Choose the repository's own folder, run `git init` there, or choose
**Chat in this folder instead**.

### "… is inside the repository …; choose the repository's own folder"

You chose a folder inside a repository. Choose the top folder of that repository: the one that
holds `.git`.

### "… is your home folder, and a task's agent would be granted everything in it; choose the repository's own folder"

A task's agent can reach everything in its folder, so the app refuses your whole home folder.
Choose the project you mean.

### "git was not found on this machine, and a task works on its own branch; install git, or Ask without a folder"

Install git with `xcode-select --install` (or Homebrew), then reopen the app. **Ask without a
folder** still works without it.

### "… does not exist; check the path, or use Choose…"

The path you typed is not on this Mac. Check for a typo, or use **Choose…** to pick the folder.

### "type the folder as a full path starting with /, or use Choose…"

A typed folder must be a full path that starts with `/`, such as `/Users/you/code/app`. Use
**Choose…** to pick it instead.

## The Environment report

Open **Environment…** in the palette (`⌘K`) to see these.

### "the shell didn't answer (…), likely a slow or prompting ~/.zshrc; put PATH edits in ~/.zprofile, then Check again"

The app starts your login shell to read your PATH. Something in `~/.zshrc` took too long or
asked a question, so the shell never answered. Move PATH changes (Homebrew, npm, `~/.local/bin`)
into `~/.zprofile`, which is read without the slow parts, then reopen the app. Your CLIs are
probably installed: this is not "not found".

### "… not found. Install … so … on the login PATH"

The shell answered, and the CLI was not in any folder on its PATH. Run `which <name>` in a new
terminal. If it prints nothing, install the CLI. If it prints a folder, add that folder to the
PATH in `~/.zprofile` and reopen the app.

### "… was not found on the login PATH; install it, or check the environment report"

A chat panel could not find its CLI. Same fix as above.

### "once, at launch. A CLI installed since is not seen until relaunch"

The report shows what the app found when it started. Quit and reopen it after installing a CLI.

## A terminal that ended

### "This session ended unexpectedly"

The program in the panel exited by itself. The line under it says why:

- **killed, usually by memory pressure** (status 137): macOS ran low on memory and stopped it.
  Close panels you do not need, then **Restart with last prompt**.
- **the command was not found** (status 127): the command is not on the PATH the app read. See
  [The Environment report](#the-environment-report).
- **stopped by an interrupt** (130) or **stopped by a termination signal** (143): something
  stopped it on purpose, such as `Ctrl-C`.
- **ended with status …**: the program's own error. Scroll up in the panel for its message.

### "Session host stopped responding. tmux server on this Mac didn't answer for 20s."

tmux, which keeps your terminals alive, stopped answering. Your panels are paused, not lost, and
their output is buffered. The app retries by itself. If it does not come back, run
`tmux kill-server` in Terminal and reopen the app.

## After a crash

### "Terminal Canvas closed unexpectedly last time. Your canvas is back as it was last saved"

The app was killed, crashed or the Mac lost power, so it did not get to quit cleanly. Your
layout is back. With tmux, terminals that were running are reconnected and named in the same
sentence.

**Open the previous canvas**, when it is there, opens the canvas as it was before the run that
crashed, as a new workspace beside this one. Use it if the canvas that came back is the one that
keeps crashing.

**Report this** under that line prepares a GitHub issue from the errors the app recorded. It
first shows how many secrets were replaced and what the issue says; **open the draft** opens it
in your browser, where you read it and submit it yourself. Nothing is sent until you do.

### "… when the app closed unexpectedly. Start again or leave stopped"

For example "Shell ended when the app closed unexpectedly". These panels were running and did
not survive. Click one to start it again, or leave it.

### "… stopped when … Click … to start it again"

For example "Shell stopped when you quit. Click it to start it again". Without
*Keep agents running after quit*, quitting stops terminals. Click one to start it.

### "Terminal Canvas could not start"

The app failed before its first window. The box shows the error. Its details, with secrets and
your home folder removed, are in `crash-log.jsonl` in
`~/Library/Application Support/Terminal Canvas/`. Please report it with **Prepare feedback…** or
the [feedback form](https://github.com/alexnieves-cs/terminal-canvas/issues/new?template=feedback.yml),
and attach that file if you are happy to.

## Still stuck

**Prepare feedback…** in the palette opens a draft issue in your browser with the version and
what the app found, scrubbed of secrets. You read it and send it yourself.
