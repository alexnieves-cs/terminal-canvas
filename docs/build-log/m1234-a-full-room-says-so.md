# M1234: a room with no seat left says so, and the small things the last reviews found

- **A full room.** A room whose seats are all taken by conversations the runner gives nothing to had open work, and nobody
  heard of it: the lead's hire was refused by the rooms and passed over. It now says that the room holds the most it can, so
  somebody has to be taken out first, also when somebody in another room is free: a loan needs a seat too.
- **An agent whose profile was deleted is not fetched home from a loan**, because nothing could be given to it there.
- **"Give it to" never names an agent whose profile was deleted.** `whoGoesOn` takes who the runner can start, as `look`
  does. The room's own card (`one/room/Between.tsx`) is another lane's, and still asks without it.
- **One request is told once.** An agent is seen to need you a moment before its request has a name. Put away in that moment,
  the same request was told again under its name.
- **"Status?" is a question.** So are "Cost?", "Stuck?", "Any news?" and a few more of one or two words. Without the question
  mark they are still work, because a task may be called that. With it they are a question even when one is.

Checks: `lead.look.18`, `lead.look.19`, `lead.go.4`, `news.14`, `answer.ask.11`.
Not tried: a real Mac, or a real room of 24.
