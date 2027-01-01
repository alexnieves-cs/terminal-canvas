# M1409: A new agent never takes a name, or a folder, that an older one left behind

A conversation's id is also how its folder and its process are found. A new id is counted up from the highest the window knows of
as it loads, and it did not know of all of them.

- **A folder that outlived its task.** Delete a workspace, and the folder its agent worked in is kept, by design. After a restart
  a new task could take the old id, and was put to work in the old folder, among files nobody had saved.
- **A conversation with no panel.** Load the window again in the middle of a start and main still holds the chats that were opened.
  Your next own chat took the name of one, and showed you that one's work.

Both are asked for at the start with everything else (`main.tsx`), and one that cannot be read does not hold the window back.

- **A workflow's last steps** run after its panels are placed. Switch workspace meanwhile and its note landed in the other one. It
  stops there now, and says so. One that opens another workspace by a step of its own goes on there, and the chats
  it opened first are no longer lost.
- **Decisions** put a task whose folder was still being made under what is being worked on. It is under what waits.

Held to by `one-behind.ids.1`, `.2`, `flow.1` and `.2` in the built app, and `decisions.rows.6`.

**Not done:** a tournament, "open as chat" and a chat that main asks for do not ask whether the workspace is still the same, and neither do the
workers of a pool that is already running. A step that is under way as you switch still lands where you went,
and after a step that offers a new workspace from a template the rest is not held to any.
"New workspace from template" that is refused because you left takes you back to where you began.
