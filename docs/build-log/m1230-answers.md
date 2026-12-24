# M1230: the lead answers questions from the record, with cards you can check

A question and what the app has recorded go in, and a sentence or two and a card or two come out. There is
no screen yet, and nothing calls this yet.

## What it is

- `src/shared/answers/ask.ts` reads a sentence: one of six questions the record answers, a question that needs
  judgment, or work. It also finds the names and files in it, for the prompt bar to tint.
- `answer.ts` and `record.ts` answer the six: what changed, why did it fail, what did it cost, who is stuck,
  what waits for me, is it safe to accept.
- `judge.ts` and `src/main/answers.ts` ask the planner the rest: one run with no tools, no servers and no
  project folder, as a plan is made.

## Why it is shaped like this

- **A claim cannot be made without a source.** `Claim.from` is a list with at least one thing in it, so a
  sentence with nothing behind it does not compile. What is not known is `unknown`, which must say what would tell.
- **An answer is worked out again, not kept.** A kept answer keeps its question and the day it was asked. Its
  cards are always about now, and "today" becomes "on the day you asked". Only a planner's words have a time on them.
- **A known question must be wholly known.** "Why did the payment page fail?" goes to judgment when nothing is
  called that. Matching loosely would answer it about the task in front of you, and it would read well.
- **It never says safe.** It says what was shown and what is missing. The verdict, the steps left and what waits
  come from the modules that already decide them.
- **No reported cost is not zero.** A conversation that worked on two tasks is not split between them: it is
  named and left out. A cost by the day is not recorded, so it is not known.
- **The planner gets no agent's words.** A finding or a reason can hold whatever the agent read. It gets states,
  counts, what a command is called and how it ended. Never a command's flags or settings, which is where a
  password is typed. A sentence of its is kept only if it names a card, has no number that card lacks, does not call
  the work good, and does not say "passed" where the card says "failed".
- **A failed run is found whichever way it is asked about.** The room hears of a run only when an agent reports it,
  so the runs in the task's folder are read as well, and a block or a finished review does not hide one.
- **Taking a question for work costs more than the other way round.** So a sentence that can only be a question is one
  without its mark too, and one that turns out to be a wish can still be started as work.
- **Scrubbed, then cut.** Titles and commands go to the planner one line each, and half a token is not one the
  scrubber knows.
- An imported room nobody has looked over is left out of every answer, and the answer says so.

## Limits

- English only, as the rest of the app is.
- "This week" is the last seven days, and "this morning" is today. The sentence says which.
- What is kept of a planner's reply is a filter, not a proof. A sentence can still be wrong in words of its own. Its
  cards are beside it.
- After the clock is set back, something recorded ahead of it reads "just now".
- It has not been asked of a real planner yet. That comes with its channel.

Checked by `scripts/verify-one-answers.cjs`.
