# M1241: a room learns from being corrected: what you send back can become a rule, and every later order carries it

You send a change back with a sentence. The room offers that sentence as a rule, or a better one from the agent that
fixed it. You approve it, change it or drop it. From then on every agent that builds, breaks, fixes, settles or reads in
that room is given it, and whoever checks the work says whether it was kept. There is no screen yet: this is the record,
the moves and the runner.

It was run with the real Claude, once each way (`scripts/one-room-live-learns.cjs`). Asked for a new function, a room that was never
corrected left the README alone. A room whose first task was sent back for exactly that was offered a rule by the agent
that fixed it, and after a yes the next task came with its README section, and the breaker and the reader both named the
rule and said what they had looked at.

## How it works

| Step | Where |
|---|---|
| A suggestion is worked out from the room's own record, never stored: every time you sent work back, and what an agent put as a rule after a finding | `suggestionsOf`, `src/shared/rooms/learned.ts` |
| It becomes a rule when you say so, in your words | the moves `learn`, `share`, `keep` and `pass`, `src/shared/rooms/moves.ts` |
| Every order carries the rules as they stand when it is sent | `theRules`, `src/renderer/one/room/words.ts` |
| The breaker and the reader answer for each rule by a code | `RULES_ANSWER`, the same file |
| What cannot be read for certain is asked again: a broken rule under a code nobody knows, a key said twice, a bad verdict that names nothing. Asked twice, the work stops | `byTheRules`, `src/renderer/one/room/run.ts` |
| A broken rule is a finding in the rule's own words, whatever else the verdict said | `byTheRules`, `src/renderer/one/room/run.ts` |
| What taught it, who was given it, when it last mattered, and whether it is idle | `lifeOf`, `learned.ts` |

## Decisions worth knowing

- **Nothing becomes a rule without your yes.** The four moves are refused from the lead, which also cannot write a note in
  your name or remove one. An agent's suggestion is a line at the end of its report and nothing more.
- **A rule in force is a note in your name.** There is no second list, so what you wrote in a room before this is a rule too.
- **It is not a second learner.** What makes two findings the same is the lessons' own measure (`lesson-proposal.ts`).
- **An agent is asked for a rule only when it would help**: after you sent work back, or when other work in the room went
  wrong the same way.
- **A rule belongs to its room.** You can lend it to every room. A room that nobody has looked over lends nothing, and a
  room that arrives from outside brings notes, which no agent is told.
- **What you say when you send work back is part of the task from then on**, and whoever breaks it or reads it is told so. In
  the first live run the reader sent the work back for having what you had asked for, because nobody had told it.
- **The code belongs to the words.** Reword a rule while it is being checked, and nothing said of the old words is written down
  about the new ones. An answer that the old ones were broken is asked again.
- **"Does not apply" is an answer.** Agents write it in many ways, and hardly any of them stops the work. Only a doubt that a rule
  may be broken is asked about, once, with what was wrong in the answer.
- **A room nobody has looked over gives no orders**, so a conversation that was going when it was brought into one keeps its
  own tools (`roomPromptFor`).
- **The lead cannot get a rule in through the file either.** A stored move of the lead that touches a rule of yours is not
  read, and undoing one is refused.
- **A word an agent looked for has not moved its shell.** (`astray`, from M1240.) After `grep -rn "source" src` every command
  was a question. What would go through as reading or editing its own copy no longer counts as leaving it.
- **Idle means a month without mattering, though five pieces of work were given it.** One that was hardly used is not idle, and
  new words start its time again.
- **A no is remembered**, and so is removing a rule that came from a suggestion. Both can be undone.
- **At most 20 rules in a room**, 300 letters each, because every agent reads them all. The same number can be lent. A longer one is refused, not
  cut: half a sentence is another rule. What you said when you sent work back can be longer; then the offer is its beginning
  and says so (`cut`).
- **More letters count as hidden**, for the app's other lessons too (`lesson-proposal.ts`): the ones drawn as nothing, and the
  selectors that can spell a message after any letter.

## Who can take a piece of work

The runner asks `ready(teammateId, item, state)` about every agent it could pick: now (with a rank), wait, or no with a
sentence. Among agents who have not begun,
work goes round one that has to wait. One that already has a side of it is waited for: in a room of three, another breaker
in its place would leave nobody to read it cold. When nobody may take it, it stops and says why. Without the hook
everybody is ready. The agents lane fills it.

## Limits

- "Every room" is every room of this workspace.
- The first order takes the rules as they stood when its folder began to be prepared, which can be some seconds earlier.
- Closing a room takes back the rules it lent.
- When everybody has to wait, the room does not say so yet. A breaker who has to wait is waited for even in a room of four,
  where somebody else could take it.
- A joiner inside a word (Persian, Hindi) counts as a hidden letter, so such a sentence cannot be a rule yet.
- A rule that was broken is believed on the word of whoever checked. The work goes back, and the builder can answer it.

## Checks

`scripts/verify-one-room-learns.cjs` for the record and for the words each agent is sent, with scripted agents in a real
repository. The world they work in moved to `scripts/lib/room-world.cjs`, which `verify-one-room-runner.cjs` shares.
