# M1278: the floor and the line above the prompt bar count the same things

In a live run with real agents a finished task waited for an answer. The line above the prompt bar said so, and the
floor said "Nothing needs you."

**Why.** In a room set to "ask if risky", whether a finished piece waits for the person is partly main's to say, and it
says so a moment after the room recorded the work (`rules/ask-room.ts`). No agent, chat or room changes with that. The
bar reads everything again every twenty seconds and so found out. The floor reads only when something it listens to
moves, and it did not listen to this.

**Now.**

- The floor hears it (`useFloor`).
- There is one list. `factsNow` (the lead's answers, lent by YA) takes what waits from the floor rooms it already made,
  and does not work it out a second time.
- A request you have just answered leaves the floor in the same frame, as it already left the bar. It is told apart by
  conversation as well as by number, because two conversations can number their requests alike. The bar went by number
  alone.
- In a room nobody has looked over, what the file says of its work is not counted. The room itself is, as one to look
  over. The bar already left it out.

**Check.** `scripts/verify-one-floor-waits.cjs` mounts the floor's real hook once, changes one thing through the stores,
and holds the headline's number against what the lead's line is made from: work that was read, work main leaves to you,
blocked work, work that came back too often, a question, requests, an answered one, and an agent that needs you on its
screen. With the one line taken out of `useFloor` again, `one.waits.3` fails the way the live run did.

**Not done.** The bar can still be up to twenty seconds behind the floor for what main leaves to you, because it does not
listen for it either. An agent that asks something in a room nobody has looked over is counted on the floor and not said
by the bar: the lead says nothing about such a room.
