# M1231: a question that needs judgment can be asked of the lead's planner

`lead:answer` takes a question and up to 24 cards, each as one line, and gives back sentences that each name the
cards they rest on. Nothing on the screen calls it yet. The answer that grows out of the prompt bar does, next.

## What a second look at M1230 found, put right before this opened

- **How a run ended is never read off a line.** A task may be called "Show passed orders", and "its tests passed"
  was kept because the word was there. Each card now carries which runs passed, which failed, whether the work is
  merged and what step it is at. A sentence is held to those clause by clause, each run to its own result: a run the
  card does not have cannot be spoken of. "It was read" needs somebody to have read it.
- **What would tell you is held to rules of its own.** "Run the tests and see if they pass" is kept. "Look at it: it is
  safe to accept" is not, because after "I do not know" that reads as the answer.
- **A letter that grows when it is made small could hang the app.** Some Turkish text before a task's name made the
  search for that name never end, in the main process, where no time limit reaches it.
- **Only a known runner keeps its second word.** `npm test` does. `vault login hunter22` leaves as `vault`.
- **A cost says who it leaves out.** Whoever has the task now counts, and so does a conversation that also worked in a
  room you have not looked over.
- "Why is this stuck?" of work that came back broken tells what broke it. It said "It is not stuck."
- A task merged in one room and built again in another is told as merged, once, also when it is the only one.
- "Is it merged yet?" is answered yes or no before anything else. Of a room, it asks what was merged.
- An agent putting right what came back is said to be at work on it.
- Merging what could not be merged is what answers that, so it is no longer told as ignored.
- An agent lent to another room asks once, in the room it is in.

## A task the planner calls small

`LeadTask.small` is set only when the planner says a task is one contained change with no design to decide, and goes
when you reword the task. Lane YG picks a lighter model from it. A plan made from your words alone never sets it.

## Limits

- The rules on the planner's words are still a list of words, not a proof. The cards beside a sentence are what to believe.
  They drop some true sentences too: "its checks passed" has to say which.
- At most three questions are with the planner at once, and a line over 4,000 characters is refused.
- It is given a minute. A run that failed is still counted in what was spent.
- No real planner has been asked. This container has no Claude Code signed in, so the replies in the checks are
  written by hand in the shape its help describes.

Checked by `scripts/verify-one-answers.cjs`, `scripts/verify-one-lead.cjs` and `scripts/verify-ipc-surface.cjs`.
