# M1201: an agent working in a room can open its own browser

Lane YB, second part. `tc browser …` for any agent that can run a command, and a `browser` tool in `tc mcp`. Both send
the same request, and main reads it again from the start. Still no screen.

**Who has one.** `browser-doors.ts` answers for every command, from main's own records: `labs.oneZoom` is on, the
agent sits in a room that somebody has looked at, the room is not stopped and not finished, and the agent is in a
turn, not told to stop and not taken over. The engine asks again right before it touches the page. While a page is
open the rooms are looked at four times a second, so Stop everybody closes it without the agent's help.

**Whose browser it is** comes from the panel's token and never from a field. A field that does not exist, such as
"allow", is refused and not ignored.

**How the agent knows.** Claude Code's standing order gets a few lines about it, and it is started with permission for
`tc browser` alone, so it does not ask about each click. Other agents can use the command and are not told of it yet. Main judges each click itself. Everybody else sees nothing
new: `tc` alone prints the help it did before, and the MCP tool and the command exist only where main set
`TC_BROWSER`. Elsewhere `tc browser …` is still a kit's to use.

**A question** goes on the agent's own card, named `Browser asks`. It counts as high risk, so a room on Go ahead still
puts it to the person. It has a new name each time, so no earlier yes answers it. The card shows the question in
words. When the browser is closed or stopped, the question leaves the card. One that is open when the agent's turn ends
stays, and a yes to it counts in the next turn. It counts for what the card said and no more:
the words beside the button, the name of the field and its site are part of the question, and are read again after the
yes. A sum the page asks about afterwards is a new question unless the card showed it.

**Where things are.** Allowed sites are in `browser-sites.json` in the app's own data, for each room, and not in the
room: a room can be sent to somebody else, and a yes must not go with it. Pictures are in `browser/`, in a folder
named by a hash of the panel's id. What a browser did is a row in the run record, with the address, the picture by
name and the task it was for.

**Decisions**

- An agent whose turn is over has no browser. A program it left running does not go on using the page.
- A room's first builder is started a moment before it has its seat. Its folder is a lane, so any chat
  in a lane is told it has a browser while it works in a room. One that is in no room is refused when it asks.
- A no holds until the agent's turn is over. Whoever sends it on may have changed their mind.
- When main has not kept a room's end (its last agent leaves, its plan is all done), the page closes and with it
  everything the browser held.

**Tried with a real agent.** `scripts/one-browser-live.cjs` starts the built app on Linux with a real Claude Code agent
and nobody at the keyboard. It built a counter page, started its server, opened it, read it, clicked, typed a step,
checked the number, took a picture, and committed. The script is run by hand.

**Checks.** `verify-one-browser-doors.cjs`.
