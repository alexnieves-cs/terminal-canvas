# M1222: what an agent said, ran and changed opens and folds in its own screen

In an agent's full screen each answer, order, command and change is a card with depths (M1220, M1221). Behind `labs.oneZoom`.

- An answer starts whole. A command and a change start short: where it went wrong, or the first dozen changed lines, and how
  many more there are. An order from the room starts as one line.
- What a person wrote is never folded and has no marks.
- What must be seen is in every form: a report's verdict, an order that did not arrive, why a change was not made, and that nobody
  heard whether it was.
- Several edits in one call are told apart. Before, they read as one passage.
- The whole of a long change is there. Before, it stopped at 600 lines.
- The small screens in a room are as they were.

`scripts/verify-one-depth-chat.cjs` drives it in the real screen.

## Not done

- What you open is forgotten when you leave the agent's screen. It is remembered for the length of a room once the room
  layer mounts `DepthRoom` (M1220), which the camera lane adds next.
- A step that is only a line (`Read a.ts`) still has no result to open.
