# M1243: an agent that waits for its turn gets it, a renamed clash is still a clash, and a room holds what you opened yourself

## An agent that had to wait was never started

With "Agents working at once" set in Settings, a message past that number waits. It was sent when the agent it was for
finished a turn. One that was idle has no turn to finish, so it waited for good: a room under that setting stood still
without a word. Found by the first check that put a room behind the app's own keeper of agents. Now, when a turn ends or a
working agent is closed, whoever has waited longest is next, after what the agent that just ended was asked itself
(`serveWaiting`, `src/main/agent-session.ts`). They are served as well when you allow more in Settings. This is the same for
every conversation in the app.

Stopping an agent that only waits keeps its message in the conversation, marked as never sent. Without that, "Pause all"
would stop the one at work and so start the next. A room takes it as a stop: it says so and waits for you.

After a panel is closed the next one begins a third of a second later: the panels of a workspace are closed one by one, and
none of them may begin in between. An agent you hand back waits as well when others fill the places.

Nobody is served in the middle of another agent's turn end, where that agent is about to take its own next message: with
the budget raised and more than one waiting, two began for one place (28 of 300 random runs). And once you raise the
budget, reaching it again stops everybody again. It did so only the first time.

Codex and Copilot run one program for each turn, and the program closes a moment after the turn ends. Until it has closed,
that agent keeps its place, because its own next message goes out then. It counted as free, so three worked where two may;
closing the panel in that moment started nobody (`takesAPlace`).

Closing an agent takes its spending with it. If that makes room in the budget, whoever waited begins.

Limits:
- When a usage window starts anew, the app hears of it from the next agent that works, not from the clock.
- A message you queued for the very agent that works still goes out when its turn reaches the budget. Everybody else waits.
- Changing a message that waits puts it at the back of its agent's own line.
- "Stop everybody" in a room takes back an order that only waits, so it does not stay in the conversation as never sent.

## A clashed file that was renamed

A file two sides changed, renamed with git's marks still in it, was not seen as a clash, so a room on "Go ahead" could
accept it. When a clashed file is no longer there, the files that are new since are looked at for the marks as well. Not by
likeness: git calls a small file that was half settled another file.

Three limits. A file moved with plain `mv`, which git was not told of, is not seen as a clash when the work already waits for your decision. A clashed file renamed over a file that was already there is not found this way. And with a clashed file deleted, a new file that is about such marks is taken for one. It asks; it does not accept.

## What you opened yourself

A plain terminal had no place in a room. A room now has `yours`: the ids of panels you opened and keep there, at most 24.
The moves `bring` and `take-out` are yours alone, can be undone, and work in a room nobody has looked over, because they
start nothing. Bringing a panel takes it out of any other room. A panel is never an agent's and yours at once: hire the
agent in it and it leaves the list. No agent is told of these, and a room that arrives from outside brings none.

The room's screen has the place for them after the agents (`YoursTiles`, `src/renderer/one/yours/`). It draws nothing yet:
that is lane YO's (M1303). A panel you close stays in the list until it is taken out, and whoever draws it passes over it.

## What is said about a rule

Two reviewers of M1241 found that a clear answer with one more key beside it ("where", "evidence") was asked again. Now
broken is broken whatever stands beside it, and kept is doubted only by a mark that says broken. Saying it under another
name (`broken_rules`, "Rules"), in a list, or as a name with "is broken" behind it is asked about. Anything else beside the verdict (`tests_failed`, `failures`) is no mark against a rule. Sentences are read the same way: "fails without the fix" says how somebody looked,
and "no violations" is not a violation.

## Checks

- `scripts/verify-one-room-limits.cjs`: a room behind the real keeper, for how many work at once and for what may be spent.
- `scripts/verify-one-room-clashes.cjs`: five ways to leave, move or settle a clash, in real repositories.
- `move.bring`, `saved.yours` in `scripts/verify-rooms.cjs`.
