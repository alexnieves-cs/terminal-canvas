# M1232: a question in the prompt bar is answered above it, and everything it says can be opened

Write "What changed today?" and the bar's button says Ask. The answer grows out of the bar: a sentence or two, and a
card or two for the work, the run, the cost or the agent. The six common questions are answered at once from the record,
with no model. One that needs judgment goes to the planner (M1231), and the panel says that it is thinking.

- **The names are the way in.** A title or an agent in a sentence is tinted and opens its proof or its screen. What a
  sentence rests on besides is a small button at its end. What a run printed opens inside the answer, at its end.
- **Going to look puts the answer aside**, because it would cover what you went to see. One press brings it back.
- **It stays true.** An open answer is made again when a room, a chat, a terminal's agent or the clock moves. Only what a
  planner wrote is kept as written, and it says when. A task's folder is read again each time its answer comes into view,
  not all the while it stands there.
- **Kept in the room** is the question and never the answer: it is answered again each time you open it, in the plan column.
- **A question can be made work instead**, with the switch over the bar or from the answer. On an agent's screen a
  question goes to that agent unless you say otherwise, because that is who you are talking to there. With a file
  attached it is never a question: the lead reads no file.
- **Names and files are tinted as you type them**, with lane YL's marks, and open from the bar. A file opens in your
  editor, looked for in the folder the room works in.
- What questions to the planner cost is counted as "Questions to the lead".

`sayToLead` in `src/renderer/one/answers/say.ts` is the same door without a screen, for lane YV.

## Put right in the answers themselves

From what the last two reviews of M1231 found:

- "Is it merged yet?" of a task merged in one room and built again in another said no. It says when it was merged.
- "Ada is at work on it" was said of an agent that was not working. Then it says that Ada has it.
- A planner's sentence about two tasks is held clause by clause, each to its own card. "npm test passed" had been true if
  it passed for any of them.
- What would tell you never says to accept, approve, merge or ship, except as "before you …".

## Limits

- A name shared by two things is not tinted, unless one of them is in the room you are in.
- A name of one letter is never a link.
- The rules on a planner's words are a list of words. It can still name a run in words the list does not have.
- No real planner has been asked, and nobody has seen this on a Mac.

Checked by `scripts/verify-one-answer-panel.cjs`, `scripts/verify-one-answer-words.cjs` and `scripts/verify-one-answers.cjs`.
Look at it with `npm run dev:web`, then `/one-lead/?scene=answers`.
