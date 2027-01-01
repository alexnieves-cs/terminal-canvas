# M1278: the floor and the line above the prompt bar count the same things

In a live run with real agents a finished task waited for an answer. The line above the prompt bar said so, and the
floor said "Nothing needs you."

**Why.** In a room set to "ask if risky", whether a finished piece waits for the person is partly main's to say, and it
says so a moment after the room recorded the work (`rules/ask-room.ts`). No agent, chat or room changes with that. The
bar reads everything again every twenty seconds and so found out, late. The floor reads only when something it listens
to moves, and neither of them listened to this.

**Now.**

- Both hear it (`useFloor`, and `useMade` in `one/answers/use-facts.ts`, lent by YA).
- There is one list. `factsNow` (the lead's answers, lent by YA) takes what waits from the floor rooms it already made,
  and does not work it out a second time.
- Two requests of one agent are two things, in the line and in the answer it opens, as they are on the floor (lent by YA).
- A request you have just answered leaves the floor in the same frame, as it already left the bar. It is told apart by
  conversation as well as by number, because two conversations can number their requests alike. The bar went by number
  alone.
- In a room nobody has looked over, what the file says of its work is not counted. The room itself is, as one to look
  over. The bar already left it out.

**Check.** `scripts/verify-one-floor-waits.cjs` mounts both real hooks once, changes one thing through the stores,
and holds the headline's number against what the lead's line says: work that was read, work main leaves to you,
blocked work, work that came back too often, a question, requests, an answered one, and an agent that needs you on its
screen. With the one line taken out of `useFloor` again, `one.waits.3` fails the way the live run did.

**Not done.** The line says only what you have not been told of yet, so its number can be lower. An agent outside every
room is counted on the floor, which says where it is, and the line does not mention it. An agent that asks something in a room nobody has looked over is counted on the floor and not said
by the bar: the lead says nothing about such a room.

**Also here.** `OneZoom` wraps each level in `DepthRoom` (YD's, M1220), so each thing keeps its depth until you leave the room
and not the screen you opened in it. And `bench-one` says, for the worst frames, which thread the page was waiting for.
