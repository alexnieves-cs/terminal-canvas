# M764: a Cmd-clicked program is shown, not run

Refactor audit finding 3.

**The gap.** `link:open` (M51) limits URLs to http(s), but any existing PATH went to
`shell.openPath`, and macOS runs what it opens when the path is an app bundle, a `.command`
(Terminal runs it), an Automator workflow, an installer, or a plain file with an execute bit. The
text that gets underlined comes from terminal output, which an agent or a remote command writes.
So a printed `./Payload.app` or `~/Downloads/fix.command` was one Cmd-click from running.

**The fix.**
- `main/link-open.ts`: `runsWhenOpened(path)` matches those bundle and file types, plus a regular
  file with an execute bit (`isExecutableFile`, injected so the rule stays plain-node). Such a path
  resolves to a new `reveal` result with a sentence, ahead of the editor and default-app branches.
- `bootstrap/panel-handlers.ts`: a `reveal` calls `shell.showItemInFolder` and answers `opened` with
  the sentence ("shown in Finder, not opened: … is a program, and opening it would run it"), which
  the palette already shows for an `opened` reason.
- Found while writing the check: a bare `run.command:3` (no slash) matched the scheme test and was
  refused as an unknown scheme. A target whose colon part is `:line[:col]` is now read as a path.
- `verify:tmux link-open.reveal.1`: an app, a `.command` with a line, an installer, a `.webloc`
  and an executable are revealed with the sentence; a Markdown file still opens. `link-open.1`
  still passes unchanged.
