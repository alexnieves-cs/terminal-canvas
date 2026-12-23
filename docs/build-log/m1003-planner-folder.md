# M1003: drafting a team or describing a tool no longer runs inside the folder it is about

- **`claude -p` started inside a clone obeys the clone.** Print mode asks no trust question, so it reads that repository's
  `CLAUDE.md` and runs the hooks in its `.claude/settings.json`, in a folder nobody has read yet. `--tools ""` stops neither.
  The team planner (M903) and the tool maker (M252) both did it. They now run in the person's home folder.
- What the planner knows about the folder is unchanged: main reads the script names and top-level names and puts them in
  the prompt. It no longer sees the repository's `CLAUDE.md`, so a team draft can miss a convention written there.
- **Left as it is:** the lesson proposer (`lesson-proposer.ts`) runs in the repository on purpose, on lessons from
  work already done there.
- `OneEngine` also carries the canvas's `reloadTeammates`, for the lead: a teammate saved without it is missing from
  `engine.teammates`, and a swarm start refuses it. It answers when the canvas's own list is current; `engine.teammates` follows a render later.
- Neither run loads the person's MCP servers any more (`--strict-mcp-config`): the prompt carries script text a stranger may have written.
- **Still open:** a chat is `claude -p` in its folder too, so the first message to an agent in a clone nobody has read runs that
  clone's hooks. A person starts it, but the app never says so.

## Tested

`gt.main.1`, `gt.main.5` and `tool.gen.1` were seen red against the old code. The checks use a stand-in for `claude`; no real run was made.
