# M1136: the plan gives work on the way the room does, and says when it is stopped

The plan had its own way of sending a stuck piece on. It wrote down who has it now, and did not wait for the agent that was
still writing in that folder. The room's way (M1112) waits, so the plan now uses that one.

- **Giving it on goes through the room's `giveTo`.** Whoever is at it stops first. That can take ten seconds, so the button
  says so and waits, a second press on it is the same press, and the lead's other work goes on meanwhile. What went wrong is
  said where the lead's own trouble is, with the task's name, and stays until
  that task is pressed again or has gone on. The plan's own copy (`goOn` in `src/shared/lead/go-on.ts`) is gone.
- **"Try again" for finished work that could not land**, through the room's `unblock`. The plan showed the reason and no button.
- **In a room you stopped, no row looks busy.** A task somebody had says "Stopped while Ada was building it", unless that agent
  is still in a turn. A stuck one says to press Go on first.
- **The plan and the room's card use the same words** for the same press: "Give it to", "Keep going with", "Try again with".
- **The lead leaves a stopped room alone.** For a piece that was stuck or half done, it could still hire somebody there, or lend
  an agent to it or out of it. In a stopped room `whoGoesOn` names nobody, so neither the plan nor the room's card offers to
  give work to anybody by one press.

Checks: `desk.go.1` to `desk.go.4`, `desk.words.4`, `lead.go.1`, `lead.look.7`, `lead.look.16`, `lead.bar.17` to `lead.bar.21`.

**Limits.**
- Finished work in a stopped room is still offered to the room's rule, which refuses, and after five minutes that is written
  down as a block. The fix is in the proof lane's `askable`, and comes with the next pull request of the run's lead.
- Nothing bounds the calls to main: one that never answers keeps its button waiting until the window is reloaded.
- A press on the plan and one on the room's card at the same moment are two presses. The later one may say the work has moved on.
- In a stopped room the card's "Somebody else…" and "Try again" for finished work are still there. Neither starts anything until
  you say go on. A blocked task's own reason may still say to try again.
- A plan you ask for in a stopped room may still bring in its agents. None of them starts.
