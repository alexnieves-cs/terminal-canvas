# M1043: the gallery, and what measures it

`npm run dev:web`, then `/eight/`: every part in every state (`?view=parts`), the prototype's first screen
made of them (`?view=floor`), and thirty changing panes over a fully lit ground (`?view=thirty`), light and
dark. It loads the 7.x stylesheet too, so a rule of the old app that leaks onto a new button shows here. It
is not part of the published site.

`verify:eight:gallery` drives it in a real window with real keys. `eight-floor-*` and `eight-parts-*` are the
shot scenes. The headline, and text on the bare ground or through a sheet, is measured at every color the
ground can reach (`eight.contrast.2`), not on one picture of it.

A hidden window on Linux is composited about once a second, and the DevTools protocol never answers for a
window with no page: the suite shows its window without taking the keyboard, and loads a page first.

## What the reviewers found

A breaker drove the parts and a fresh critic compared them with the prototype. All of it is fixed. The ones
worth knowing: a drag whose button disappeared under it never said it had left, and its overlay stayed; one
`NaN` in a light kept the ground drawing for ever; a modal went deaf to Escape when its focused button was
disabled; the glow around the prompt bar had a hard outer edge and the ring lost its corners when tall.

A second round found the agent's highlight leaking past its body and the send sweep painting a dark gap, both
only in the dark; a ground that stayed flat after a React Suspense pause (a canvas keeps one context for life,
so each mount now makes its own canvas); and two sheets opened together answering in the wrong order.
Something waiting for you now breathes for 20 seconds and then glows steadily, so a night of waiting draws nothing.

Known and left: a hairline in the prompt bar's glow at a page zoom like 67%, which the app has no way to set.

## Speed

On the Mac CI runner, thirty panes all writing over a lit, moving ground: a typical frame takes 16.7 ms in
nine runs out of nine, and 95 of 100 take under 20 ms in eight of them (28 ms in the ninth). The suite holds the typical frame under 34 ms there.

It was not so at first: about half the runs were at 20 to 100 ms. Turning one thing off at a time, in turns on one
Mac, showed that the ground and the prompt bar's ring are cheap, and so are thirty turning bodies. The cost was the
letter lying still ON each of them, which makes the compositor keep and blend a second layer per agent. Agents under
40px now move one layer (`data-calm`): the ring when the amount is unknown, the whole shape when it waits for you.
From 40px up the body still turns under its letter, so do not put thirty large working agents on one screen
without measuring.

The runner has Reduce Motion on, so the suite turns it off for itself: with it on, everything rests and any number
looks good. And one machine differs from the next, so compare two versions in turns on the same one.

Left for later, from the critic: who built, broke and read a piece of work, shown on the brought-to-you
card; and an agent's or a room's name tinted as you type it.

**Not tested:** VoiceOver on a Mac, and a window dragged between screens of different density.
