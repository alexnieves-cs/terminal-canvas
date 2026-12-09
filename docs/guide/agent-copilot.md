# Set up GitHub Copilot CLI

GitHub Copilot CLI runs in a terminal panel and in a chat panel. You need a GitHub account with
Copilot access.

Checked on 9 December 2026 against GitHub's install page.

## Install

With npm (Node 22 or newer):

```sh
npm install -g @github/copilot
```

Or with Homebrew:

```sh
brew install copilot-cli
```

## Sign in

Run `copilot` in a normal terminal. If you are not signed in to GitHub, it asks you to type
`/login` and finish in your browser.

## Check that it works

```sh
copilot --version
```

Then run `copilot` once and ask it a question. In the app, **Environment…** in the palette
(`⌘K`) should list `copilot` as found.

## What the app gives Copilot

- The **Copilot** preset: a terminal panel running `copilot`.
- A chat panel with the **copilot** row. Images go to it as files.
- A chat panel with the **copilot (acp)** row, which talks to `copilot --acp`. It adds an
  interrupt and permission requests on the canvas with Allow and Deny.

## Known limits and fixes

- **No permission requests in a copilot chat.** Copilot needs `--allow-all-tools` to run
  without a terminal, so its own policy decides. Use the **copilot (acp)** row to be asked.
- **No Interrupt in a copilot chat.** Close the panel to stop it, or use **copilot (acp)**.
- **No cost.** Copilot counts usage in its own credits, not dollars, so the app shows none.
- **No supervisor, routine or overnight lane.** Copilot takes no appended prompt.
- **Not found.** Check `which copilot` in a new terminal, put its folder on the PATH in
  `~/.zprofile`, and reopen the app.

More: [Troubleshooting](troubleshooting.md), [Supported agents](agents.md).
