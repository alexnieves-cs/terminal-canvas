# YD: Three depths (M1220–M1229)

One control for how much you see. Pinch over a card, a diff or an answer and it grows from one line, to a short form, to all of it.

**First pull request: the part.** `one/depth/`: a `<Depth>` that takes three real forms and moves between them, with the pinch, a
key and a visible control. It is what the other lanes will use, so land it in your first hours and tell YR, YA and YM.

**Done when**
- An agent's answer, a card of work, a diff, a test run and a plan each have three forms. The one-line form alone is enough to decide
  whether to open it: it says what happened, not what kind of thing it is.
- **The short forms are made from the content by rule, not by asking a model**, so they cost nothing and are never wrong. What cannot be
  shortened truthfully says how much more there is.
- Growing keeps your place: what was under the pointer stays under it, and nothing else on the screen jumps.
- Each thing remembers its depth for as long as you are in the room. One control sets everything in a room at once.
- A pinch over a card changes the card; past its last form, or over the ground, it is the camera's. That hand over is felt, not guessed.
- The diff's full form is good enough to review in: by file, colored, with the lines around a change, on 5,000 changed lines without a stutter.

**Watch for**
- The camera's pinch is in `one/camera/gestures.ts` (YS). Agree with YS how a part claims a pinch before you build it.
- A trackpad pinch is a wheel event with `ctrlKey` (`CLAUDE.md`, Gotchas). A mouse and a keyboard must be able to do the same.
- `ChatWork.tsx` and `moments.ts` are yours: how an agent's work reads. Never fold away something the person wrote.
- Their checks are `view.told.*` in `scripts/verify-one-screen.cjs`, which has no owner so that three lanes can edit their own.
