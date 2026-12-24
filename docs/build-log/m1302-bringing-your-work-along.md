# M1302: bringing your canvas into rooms: see what will happen, change it, undo it, and look a room over before it starts

The screen over M1301, in `src/renderer/one/moving/`. In the new window only, behind `labs.oneZoom`.

## What a person sees

- **On the floor**, when this workspace has work on its canvas and no rooms: "Your work can come along", with what it
  would make. "Not now" is kept, and leaves a small "Bring in work" at the top. It is also there once there are rooms.
- **The plan**, in a sheet: each room, why it is one, and who and what goes in it. A room can be renamed or left out.
  A task or an agent can go to another room, to one of its own, or stay on the canvas. Under it is everything that
  stays, with why, and "Show" takes the person to it in the current app.
- **After the yes**, one line says how many rooms came and that nothing has started, with Undo. Undo stays at the top
  of the floor until one of those rooms has been used.
- **In a room nobody has looked over**, a line over the prompt bar opens the look over: what would start and in what
  order, what had begun already, and notes that came with it. "Open it, start nothing" stops the room as it opens.

## Decisions worth knowing

- **Work that had begun waits.** A task that was being worked on, or that waited for a review, has nothing built in the
  room's own copy, so the room would build it again from nothing. The look over records it as blocked, with a sentence
  that says why, and the person turns on what they do want built there. Asking for the look over, not for each task,
  keeps that to one place.
- **Yes means the plan on screen.** Pressed while a change is still being worked out, the yes waits for that answer
  first. When the canvas changed meanwhile, the new plan is shown and nothing is made.
- **The step is for every unread room**, not only moved ones: a room from a file or from somebody else has the same
  `reviewed: false`.
- **A look over does not stop an undo.** It hands no work out. The first task given to anybody does.
- **A canvas kept back once is not trusted again.** When "Restore panel layout" was off at any look since the app
  opened, the file is behind the window, and nothing can be brought in until the app is opened again. This closes a gap
  that M1301 left between turning it on and the next save.
- The list a menu holds is made when somebody opens it: 300 menus of 22 rooms each is 6,600 lines nobody asked for.

## Proof

- `scripts/verify-one-moving-screen.cjs`, in Electron with real keys, on the canvas 7.0.0 wrote: offered, changed, made,
  undone, changed meanwhile, refused, put off, newer, and all of it by keyboard. 200 panels and 200 tasks open as a plan
  in under a second.
- `door.look.*` in `scripts/verify-one-moving-door.cjs`: what waits after a look over, that a stopped room starts nothing
  with the room's own runner, and which move can be undone.
- Pictures in light and dark were looked at: `npm run dev:web`, then `/one-moving/` (`?theme=dark&rooms=1&many=200`).

## Not done

- Not tried in the packaged app, on a Mac, or with a person's own canvas. The stand-in for main is a page.
- The floor says of an unread room that it came from somewhere else, and names an agent by its folder. Asked of the lead.
- `roomPromptFor` must leave unread rooms alone first (`src/shared/rooms/prompt.ts`): a chat that was going would be told
  it works in a room. Asked of the lane that owns it. This does not merge before that is on `dev`.
