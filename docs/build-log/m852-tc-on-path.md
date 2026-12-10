# M852: `tc` on the PATH in one click, and `tc .` (WF1)

Lane WF of the user-ready run. It changes what the app shows, so it is held for the launch freeze
in draft #203.

**The check came first.** `verify:tc-path` (plain tier) was written before the code and watched
red at 0/7, then went green.

## What it does

- **The button:** the Terminal Canvas menu has **Put tc on the PATH…**. Main's dialog
  shows three things: the profile it will write to (by path), the exact line, and that nothing
  else is written. Cancel is the default. The second button names the file ("Add to ~/.zshrc").
  A yes appends a comment and that one line. A profile that already names the folder is left
  alone, and the dialog then just says how to check.
- **Where it writes:** the profile a new terminal window reads. That is `~/.zshrc` for zsh,
  `~/.bash_profile` for bash (Terminal opens login shells), `config.fish` for fish, and
  `~/.profile` for anything else. The line puts the app's own bin folder first on the PATH:
  `export PATH="…/Terminal Canvas/bin:$PATH"`, or `set -gx PATH "…" $PATH` for fish. That folder
  is where main has kept the `tc` launcher since M54. There is no `/usr/local/bin` link and no
  sudo. If the folder name has a character a double-quoted shell line cannot hold as it is, the
  app refuses instead of escaping it.
- **`tc .`:** this is `tc task` for the folder it is run in (the panel's folder first, then
  `PWD`), and the task is named after that folder. Like `tc task`, it only proposes: Start work
  opens filled in, and a person presses Start.
- **The text around it:** the Environment report's `tc` row points at the menu item. The MCP and
  Uninstall pages of the guide say what it adds and how to take it out.

**Why a menu item and not a palette row:** the menu is main's own, so the button needs no IPC
channel, and the IPC lock is held by the crash-report stack. A palette row that opens the same
dialog is a one-line follow-up once that lock is free.

## Checks

- `profile.1`: each shell gets the right file.
- `line.1`: the folder goes first, quoted, with fish's own syntax.
- `present.1`: a profile that already has the line is left alone. A quote, a newline or a
  relative folder is refused.
- `dialog.1`: the dialog names the file and shows the line, Cancel is the default, and no dash is
  used.
- `install.1`: run for real in a throwaway home. The first install appends, the second is a
  no-op, no other file is written, and then a NEW `bash -l` runs `tc status` from that folder.
- `dot.1`: `tc .` and its refusals.
- `wire.1`: the menu item, and that main writes only after a yes.

Not proven here: zsh on a real Mac. The check uses bash because the cloud runner has no zsh. The
zsh line is the same `export` that bash runs.
