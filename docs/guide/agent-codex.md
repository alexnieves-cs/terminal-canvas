# Set up Codex

OpenAI's Codex CLI runs in a terminal panel and in a chat panel. A chat with Codex has no
permission requests on the canvas: its own sandbox policy decides.

Checked on 9 December 2026 against Codex's published install instructions.

## Install

With npm (Node 20 or newer), which is the line the app's first-run setup copies:

```sh
npm install -g @openai/codex
```

Or with Homebrew:

```sh
brew install --cask codex
```

## Sign in

```sh
codex login
```

Or run `codex` and choose **Sign in with ChatGPT**. An OpenAI API key works too, billed to
that key's account. The app looks for `~/.codex/auth.json` or an `OPENAI_API_KEY` to say
whether you are signed in, and never reads either.

## Check that it works

```sh
codex --version
codex login status
```

In the app, **Environment…** in the palette (`⌘K`) should list `codex` as found.

## What the app gives Codex

- A terminal panel running `codex`, with its state on the panel's edge.
- A chat panel: turns, tool calls and diffs as a conversation, and **Start work** with Codex.
- A conversation that resumes after a restart.
- An opt-in **codex (app server)** row for a chat. It adds an interrupt, permission requests on
  the canvas, and an appended prompt, so it can be a supervisor.

## Known limits and fixes

- **No Interrupt in a plain codex chat.** Codex has no interrupt there. Close the panel to stop
  it, or use the **codex (app server)** row.
- **Images.** A codex chat takes no images. Reference a file by its path instead.
- **No supervisor, routine or overnight lane.** Codex has no appended prompt, so those doors
  refuse it by name. The app server row has one.
- **Tokens and cost only for a chat, and only in the Sessions table.** After each turn of a codex
  chat the app reads codex's own session file (in `~/.codex/sessions`, or `CODEX_HOME`) and
  prices it at OpenAI's list price for gpt-5.5. Another model shows tokens with no price. A
  terminal panel running codex shows neither.
- **`codex` is not found after an npm install.** The global npm folder is not on your PATH. Run
  `npm prefix -g`, add its `bin` folder to `~/.zprofile`, then reopen the app.

More: [Troubleshooting](troubleshooting.md), [Supported agents](agents.md).
