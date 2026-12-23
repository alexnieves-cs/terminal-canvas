# M1141: a card opens into the proof: how it was made, who checked it, Accept and Send back

`renderer/one/proof/`, behind `labs.oneZoom`. `go({ level: 'proof', roomId, itemId })` opens it, and the camera brings it from the card with `data-proof-of={itemId}`.

## What is on it

| Part | From |
|---|---|
| What was asked, what changed, what passed on this change, what it cost, what is unproven | `receiptOf`, drawn by Decisions' own `ReceiptView` |
| Who built it, broke it, fixed it, tried again, read it cold | the room's handover record (`hops.ts`) |
| The steps back through how it was made | that record, and between its events each agent's own transcript (`steps.ts`) |
| Accept | `useDecisionAccept`, the door Decisions uses, with every refusal it has |
| Send back | your words, and line comments not sent yet, as `sent-back` in the record |

## Decisions worth knowing

- **What an agent says is quoted. What the app says is only what it saw.** "Finished and perfect" is in quotation marks under
  "built it"; "The app saw npm test failed" is the app's.
- **An edit counts from its result.** One that was denied or never answered is not shown as made.
- **A step that did not happen is a sentence.** Before an acceptance it is under *Still unproven*, after it under *Never happened*.
- **Plain Accept only when every step happened to this exact change.** Otherwise it reads *Accept anyway* and says how many
  things are open. It also says so when your branch has commits the work was never checked with, which is how the second of two
  pieces accepted in a row would otherwise land on a base nobody tried it on.
- **The room is told of a merge before the task is.** `useMissed` writes down any merge a room has not heard of as *outside*, so
  the other order would lose who accepted it.
- **A conversation that did other work too, in this room or one it was lent to, has no cost here.** It has one number and nobody
  can split it: *not measured*. So does an agent with no open chat. Each is named, so the rest never reads as the whole.
- **The button that confirms ignores a press in its first 600 ms.** It stands where Accept was, and a double click merged before
  the plan could be read.
- **Secrets are taken out before anything is cut.** The end of a key that was cut away left the start of it readable. What went
  out and what came in are scrubbed apart, so a key that became one line does not move a plus to a minus.
- **A plan on the screen goes when the piece is dropped or a rule takes it.**
- **It opens on the last edit,** and *Play* starts from the beginning.
- **The pure files are `hops.ts` and `steps.ts`, not `story.ts` and `walk.ts`.** Beside `Story.tsx` and `Walk.tsx` those are the
  same file on a Mac.

- **It is a level, not a dialog.** A dimmed page flew in with the camera as a grey box, and then covered the lead's prompt bar.
  It moves the keyboard only when it has it already, or when nobody does: you may be writing to the lead beside it.
- **An answer that comes while the camera is taking it away is said again as a notice,** and stands on the proof when you are back.

## What it does not do

- Send the work anywhere. Send back writes the record; the room's runner hands it on (ZH).
- Follow an agent whose conversation was not kept. The step says so, and says it apart from one that could not be read.
- Send more line comments than the room keeps in one message. The rest stay on the lines, unsent, and it says how many.
- Record your acceptance when the room calls the piece dropped before the merge ends. Its record takes nothing after that.

Checks: `verify-one-proof-walk.cjs` (what it says), `verify-one-proof-accept.cjs` (Accept on real repositories). How it takes the keyboard, and what it says after a flight,
no check covers: that was tried by hand in a browser, on the web build.
