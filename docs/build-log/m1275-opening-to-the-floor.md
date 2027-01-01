# M1275: a measure of how long the app takes to open to its floor

`scripts/bench-one-open.cjs` makes ten rooms and thirty terminals, quits the app as a person does, and opens it again. It
times from the moment the window is there to the frame that first has the cards (`one:floor`, a mark the floor leaves once).
On a Mac: Actions, `bench-panels`, `what: one-open`. Over a second is red.

The startup splash lies over everything until it has gone, so the measure also says when the floor can be seen.
