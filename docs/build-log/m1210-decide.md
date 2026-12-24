# M1210: accept, send back, allow and deny from outside the window, through one door

`main/decide.ts` and `renderer/one/proof/decide-door.tsx`, behind `labs.oneZoom`. For the menu bar (YV) and the phone (YP); nothing uses it yet.

```ts
const door = state.decide.for('the menu bar', ['accept', 'send-back', 'allow', 'deny'])
await door.list()                       // { ok, items, rooms } or { ok: false, no, reason }
const seen = await door.show(item.id)   // { ok, short, key, until }
await door.answer(seen.key, 'accept')   // { ok, said } or { ok: false, no, reason }
door.onChanged(() => { /* ask for the list again */ })
```

`short.can` says which buttons to draw and `short.cannot` why one is missing. `no` is for the code and `reason` for the person:
`closed` (no window), `quiet` (no answer), `gone`, `moved` (look again), `answered` (somebody was faster), `old` (the key ran out), `refused`.

## Decisions worth knowing

- **Main asks and the window answers.** The rooms, the receipt and Accept live there. With no window the answer is a sentence.
- **You answer what you were shown.** A look gives a key for that version. Before an accept the window reads the folder, the
  checks, the room and the plan again and compares all of it; the merge then names its commits, as it does from the sheet.
- **A key does one thing once.** Pressed again it gives the first result, so a phone that lost the reply can ask again.
  It belongs to the place it was given to, and runs out after ten minutes.
- **No answer is not a no.** If the window goes quiet after an answer was sent, it may have gone through. `quiet` says so.
- **There is no "accept anyway" here.** With anything unproven, or a branch that moved on, Accept is only in the app, for every place.
- **Plans, questions and sign-ins are listed and not answered here.** They have to be read, or they name a credential.
- **A request that was cut or had a secret taken out can be denied and not allowed.** You would be allowing what you did not see.
- **A request is compared by its tool and its input,** not by its number: numbers start again with a new session.
- **Everything is scrubbed in main, field by field.** A field added in the window goes nowhere until it is added there.
- **What git committed is compared with what was read.** A commit hook can rewrite files. Before the merge the commit's tree is
  held against the staged one, for the sheet's Accept as well; when they differ nothing is merged and you are asked to look again.
- **A merge hook cannot change what is merged, and what it writes is named.** Git works the merge out before it asks the hook.
  What a hook then stages, saves or commits on top is not in that commit, so the result lists every tracked file that is not as
  the merge has it, and the record keeps the merge and not the hook's own commit.
- **What was asked for is part of what you decide.** A new title, brief or list of criteria since the look means `moved`.
- **A secret is looked for behind an escape too.** A tool's input is JSON, so a token at the start of a line reads `\nghp_…`,
  and the scrubber, which wants a word boundary, walked past it. `scrub` in `main/decide.ts` puts the boundary back, and again for text inside text.
- **Anything that goes wrong before the merge is a plain no.** `quiet` is only for when nobody can know.
- **Send back carries your words only.** Comments you left on lines stay there, unsent, because nothing out here showed them to you.

`landAccept` came out of `useDecisionAccept` and `useProof` out of the sheet, so there is one Accept and one reading.

## What it does not do

- See work in a workspace that is not open. Agents there keep running and may need you, and this list does not show them. Say "in the open workspace" where it is empty.
- Answer with the window closed. The lane for the menu bar keeps it open and hidden.
- List a room you have not looked over. Its line says to do that.
- Say who else is waiting on another computer: a team's own requests stay in the app.

Check: `verify-one-decide.cjs`, both halves joined over real repositories, with the change moved six ways between the look and the answer.
