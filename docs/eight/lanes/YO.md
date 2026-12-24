# YO: Move old work over (M1300–M1309)

Somebody with a year of canvases turns the new window on, and finds their work in it.

**First pull request: the plan of a move, with no screen.** A saved layout goes in; what would become a room, who would be in it, what would stay
on the canvas and why comes out. Run it over every shape of layout there has been: the repository's own fixtures, old versions and broken ones.

**Done when**
- **Nothing is lost, and a check counts it:** every panel, chat, task, note, teammate, receipt, saved command and connection is in a room, or listed by name as staying
  in the current app, with a way to open it there.
- It makes sense to the person: tasks and the chats that worked on them come together in a room named for what they were, not `Room 1`.
- You see what will happen first, can change it, and it can be undone completely. The layout from before is kept.
- **Nothing starts.** The room runner acts on any room with unfinished work, so a moved room arrives as not looked over (`reviewed: false`) and waits for you. A check moves
  a layout with unfinished work and runs the runner over it. Moving wakes no agent and runs no command. A chat that was going goes on, in place, with nothing cut.
- Going back to the current app, or to 7.0, still works on the same data. A check opens a moved layout with 7.0's own reader.
- Opening the new window on a canvas with 200 panels stays quick.
- What has no home in a room yet (a note, a picture, a workflow, a browser panel) is listed for the lead with how many of the fixtures have one, so wave 3 can decide.

**Watch for**
- A room is made only through `@shared/rooms`, whose record is YM's. Ask YM for a verb that is missing.
- The rules for reading saved data: absent, broken and newer are three different things (`npm run lb -- layout-schema`).
- Project, workspace and task do not merge (`CLAUDE.md`). A room belongs to one workspace.
