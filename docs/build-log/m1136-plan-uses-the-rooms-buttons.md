# M1136: the plan gives work on the way the room does, and says when it is stopped

The plan had its own way of sending a stuck piece on. It wrote down who has it now, and did not wait for the agent that was
still writing in that folder. The room's way (M1112) waits, so the plan now uses that one.

- **Giving it on goes through the room's `giveTo`.** Whoever is at it stops first. That can take ten seconds, so the button
  waits, a second press is the same press, and the lead's other work goes on meanwhile. What went wrong is said where the lead's
  own trouble is. The plan's own copy (`goOn` in `src/shared/lead/go-on.ts`) is gone.
- **"Try again" for finished work that could not land**, through the room's `unblock`. The plan showed the reason and no button.
- **A room you stopped says so in each row**: "Stopped while Ada was building it". An agent still in a turn is shown at
  work until it has stopped, as in the room.
- **The lead leaves a stopped room alone.** For a piece that was stuck or half done, it could still hire somebody there, or lend
  an agent to it or out of it. In a stopped room `whoGoesOn` names nobody, so neither the plan nor the room's card offers to
  give work to anybody by one press.

**Limits.** In a stopped room the card's "Somebody else…" and "Try again" for finished work are still there. Neither starts
anything until you say go on. A plan you ask for in a stopped room may still bring in its agents, and none of them starts.
