# M880: uninstall, and where the app keeps its data (IN4)

Lane IN of the user-ready run (M880–M889), item IN4. Docs and the cask only: nothing the app does
changes, so it is launch-safe (Wave 0).

- **`docs/guide/uninstall.md`**: quit and stop the app's own tmux server
  (`tmux -L terminal-canvas-app kill-server`, which only exists with *Keep agents running after
  quit*), remove the app (Homebrew or the Trash), remove its data, and the four things outside its
  folders it cannot remove for you: the *Terminal Canvas Safe Storage* Keychain key that
  `safeStorage` makes, lane worktrees still registered in a repository (`git worktree prune`), a
  `tc mcp` registration or PATH line, and the agent CLIs' own folders. Linked from the guide index,
  the install page, and the site's side list (`build-site.cjs` PAGES, which `demo.docs.1` requires).
- **Where the data is** was read from `src/main`, not guessed: every store, the crash log,
  diagnostics, worktrees, kits, assets, the `tc` launcher (`bin/tc`) and the control socket are under
  `app.getPath('userData')`, which for the packaged build is
  `~/Library/Application Support/Terminal Canvas` (productName). There are no LaunchAgents and no
  `~/Library/Logs` folder. Attachments go to `$TMPDIR/terminal-canvas-attachments`.
- **The cask's `zap`** already had three paths. It gains `~/Library/Caches/<appId>` and
  `~/Library/HTTPStorages/<appId>`, which macOS may create for any app and which `brew` ignores when
  absent, and a comment on why the Keychain key and tmux server are not in it.
- **`verify:package cask.4`**: every zap path is under the config's productName or appId, the guide
  names each one, and `cask-bump.cjs` (run on every release) returns the same stanza.

**Held until the launch freeze lifts:** the palette's *Reset app data* row (the rest of IN4), since
it changes what the app does. The guide's *Start fresh without uninstalling* section is the manual
version until then.
