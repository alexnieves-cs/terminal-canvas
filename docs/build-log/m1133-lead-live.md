# M1133: the lead run on real goals with real agents, and what that showed

`scripts/one-lead-live.cjs` types one sentence into the prompt bar of the built app, over a small repository it makes, and
watches. It presses only what waits for a person, and answers no when an agent asks leave. It costs money and is not a suite.

What the runs showed, and what was done:

- **A piece that came back broken three times could not be sent on.** The rooms let only a person do it and no button did.
  Its row in the plan has one now: *Give it to Cleo*, or *Try again* for a piece that is blocked. One
  that stopped again after that is offered to somebody else: in a run the same agent ended twelve times with nothing changed. `whoGoesOn` says who gets
  it (after three rounds somebody who has not built it, when there is one), `goOn` records it. It is refused when somebody
  else would get it by then than the one the button named.
- **An agent that asked for permission looked busy.** Its task now reads that it waits for your answer. The plan listens to
  the chats' open requests for this, because nothing in the room itself changes.
- **The line above the bar told about the last hire, not the plan.** A start is one thing to a person, so its plan is said.
- **A room was named with half a sentence.** The name ends at the first pause in it, and never on "and" or "the".

Also here:

- **The lead's tokens are in the app's usage ledger**, by model, a failed run too (`tokensOf`).
- **On an agent's screen the bar speaks through ZV's `tellAgent`**, so an agent in a terminal hears it too.
- **Whether a read piece waits for you is asked of `waitingFor(room, roomFacts(room))`**, the same as the runner and the pause.
- **A task taken out of a plan whose start was cut short leaves the board as well** (`added` on the draft).
- Checks: a name with many stars is counted by how often it occurs, a script name after a flag is followed, and a formatter
  behind `sudo`, `timeout` or `cross-env` is known.

**Limits.** What went wrong is kept in the room's memory, and the runner does not hand it to the next agent until ZH's next
change is in. Each plan counts as one session in the week's total. Undo beside the plan's line takes back the plan and not
the agents who came for it. Finished work whose merge was blocked has no button here. An agent's request is answered on its screen, not in the plan.

No run here ended with everything accepted; M1134 says why. That the desk hands its count to the usage ledger has no check:
it was seen in the ledger's file after a run.

Checked by `verify:one-lead` (`lead.go.1`, `lead.main.6`), `verify:one-lead-desk` (`desk.words.2`, `desk.words.3`), `lead.bar.13` and `lead.bar.14`.
