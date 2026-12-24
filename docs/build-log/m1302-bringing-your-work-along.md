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
  order, or why nothing will, what had begun already, and notes that came with it. "Open it, start nothing" stops the
  room as it opens.

## Decisions worth knowing

- **Work that had begun waits.** A task that was being worked on, waited for a review, or was finished since, has nothing built in the
  room's own copy, so the room would build it again from nothing. The look over records it as blocked, with a sentence
  that says why, and the person turns on what they do want built there. A team plan never moves its task's card, so its
  own record is read: the card says to do while the plan works, when it has ended and after it was stopped.
- **The look over does not guess what will start.** `comesOf` asks the room's own rules. Two pieces that had begun wait
  for the person, and a room gives out nothing new while two things do. A conversation with no name is given no work, and the lead
  brings somebody in for a room that has only those, when it knows the folder.
  In an empty room the lead is asked, by its own code, whether it can bring somebody in. For a moved one it mostly
  cannot: it tells the folder from a room's own agents. The first version said "Agents here begin on this" in all of
  these.
- **What was merged on the canvas since is left alone.** The room writes that down by itself, so it is neither held nor
  said to start.
- **Yes means the plan on screen.** Pressed while a change is still being worked out, the yes shows that answer and asks
  again. When the canvas changed meanwhile, the new plan is shown and nothing is made.
- **The step is for every unread room**, not only moved ones: a room from a file or from somebody else has the same
  `reviewed: false`.
- **A look over does not stop an undo.** It hands no work out. The first task given to anybody does.
- **A canvas kept back once is not trusted again.** When "Restore panel layout" was off at any look since the app
  opened, the file is behind the window, and nothing can be brought in until the app is opened again. Turned off and on
  with no look between, it is still missed.
- The list a menu holds is made when somebody opens it: 300 menus of 22 rooms each is 6,600 lines nobody asked for.

## Proof

- `scripts/verify-one-moving-screen.cjs`, in Electron with real keys, on the canvas 7.0.0 wrote: offered, changed, made,
  undone, changed meanwhile, refused, put off, newer, and all of it by keyboard. 200 panels and 200 tasks open as a plan
  in under a second.
- `door.look.*` in `scripts/verify-one-moving-door.cjs`: what the look over says is held against what the room's own
  runner then does and what the lead's own look would, over every moved room, every state its work was in and every
  choice; that a stopped room starts
  nothing; and which move can be undone.
- Pictures in light and dark were looked at: `npm run dev:web`, then `/one-moving/` (`?theme=dark&rooms=1&many=200`).

## Not done

- What comes after a task that was deleted from the board never starts, and the look over does not know that. It needs an
  order between tasks, which a move never makes.
- In a room of 24 conversations with no name the lead has no place left to bring anybody to, and the look over says it
  brings somebody.
- An empty moved room, or one with only unnamed conversations, gets nobody by itself, because nothing tells the lead its folder. The look over says so, and to
  hire somebody or ask for a plan there.
- With "Restore panel layout" off since the launch, nothing is offered and nothing is said about it.
- Not tried in the packaged app, on a Mac, or with a person's own canvas. The stand-in for main is a page.
- The floor says of an unread room that it came from somewhere else, and names an agent by its folder. Asked of the lead.
