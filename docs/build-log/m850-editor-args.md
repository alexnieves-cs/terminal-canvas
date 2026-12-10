# M850: every editor's file-and-line arguments, checked (WF9)

The user-ready run's lane WF, item WF9. `src/shared/editor-open.ts` holds a table of seven editors
and how each is handed a file at a line. `verify:review editor.1` pinned the order of the doors
(the CLI, then the URL scheme, then the default app) with VS Code and IntelliJ as examples. Nothing
pinned what each of the other five is handed, so a wrong flag for Zed or Sublime would have opened
the file at the top, with no error.

## The checks (plain tier, `verify:review`, every PR)

- `editor-args.table.1`: every editor in `EDITORS` has a row here of its documented arguments, and no
  row names an editor the table dropped. A new editor without a row is red.
- `editor-args.<id>.1`, one per editor: the argv for a file at a line and column, at a line, with no
  line, and a folder (a worktree), on a path with a space and an accent. Where the editor has a URL
  scheme, the URL is decoded the way its handler reads it and must land on the same path, line and
  column (Sublime's handler takes no column).

The rows come from each editor's own documentation, read 2026-12-09, cited in the check's comment:
`code --goto file:line[:character]` and `vscode://file/{path}:line:column` (Cursor and Windsurf are
the same CLI under their own names), `zed path:row:column` and `zed://file/…`, `subl file:line:column`
(its `subl://open?url=…&line=` scheme is a third-party handler's), and JetBrains'
`idea --line <n> --column <n> <path>` (the same for `webstorm`).

Watched failing first: with the WebStorm row deleted `editor-args.table.1` was red, and with Zed's
column dropped from its expected argv `editor-args.zed.1` was red.

## Found, and held (the launch freeze holds app changes until 15 Dec)

**A path with `#` or `?` in it does not survive the URL door.** The VS Code-like schemes and Zed's
build the URL with `encodeURI`, which leaves `#` and `?` as they are, so the URL's fragment or query
takes the rest of the path and the line: `vscode://file/r/issue #12/a.ts:3` opens `/r/issue `. Only
the URL door is affected (the CLI door passes the path as one argv entry), and only when the editor's
shell command is not installed. `%` is encoded correctly and is the control.
`editor-args.held.1` reports it as held while it stands, and goes red the day the URL lands on the
file, so the line is removed in the change that fixes it (encode each path segment with
`encodeURIComponent`).

**Fixed after the launch** (prepared as a draft during the freeze): every URL door builds its path with
`urlPath`, which is `encodeURI` plus `#` → `%23` and `?` → `%3F`. Sublime's handler takes a whole
file URL as one parameter, so its path is made a URL path first and the file URL is then encoded as
one value; before this a `%` in the path broke it too, which the old check did not ask. The held
check became `editor-args.odd.1`: for every editor with a URL door, a path with `#`, `?` or `%` lands
on its path and line. It was red before the fix (11 of 15 missed, the three Sublime cases among them).
