# M1283: accepted work folds up and lands in its room

Accepting lit the proof and sent a wave over the ground, and then the proof shrank away like any other sheet. Now it goes somewhere.
As you leave an accepted proof it folds over, is a slip with a tick and its name, and comes down where the work now stands: on the line
in the room that says "Accepted", or on the room's card if you go out to the floor. A small green ring and a little light on the ground mark the spot.

## Decided here

- **It plays when you leave, however you leave.** By hand, by the level bar or by the proof closing itself later (lane YR). It does not run on a clock.
- **Only for an accept heard while its proof was open**, and only if it still stands. Accepted from elsewhere, or after the sheet closed, it is told as before.
- **The camera is never held up.** The fold is drawn over the flight. Into a room, and onto a floor that fits the window, it is known ahead where the
  spot will be, so the slip lands about when the camera does. A floor that scrolls is waited for.
- **Pinched out, there is no paper.** The sheet has shrunk and faded under the hand by then, so only the slip is drawn, from where it was let go.
- **The sheet is hidden and not changed**, by an animation that gives it back. Going anywhere else, or a wheel or a press while the camera is on its way, puts the fold away at once. If nobody
  had been told of the accept yet, it is then told as anything else is.
- **It says who accepted it.** The room has a line only for your own accept. If the room's rule did it, or it was merged outside, the slip lands on the talk and
  the words say so. It is found by which step of the record it is (`acceptedLine`), and not by its words.
- **On the line that says it, nothing is said again.** On the floor the words stand over the card. If the line is scrolled out of sight, it lands on the talk and the words stand there.
- **With Reduce Motion nothing folds.** A still ring stands by the line, or the card with its words.
- It is transform and opacity only.

## Also here

- `Choice` measured the page at every render of whoever drew it, because it depended on an array that is built each time. It depends on the words now (found by lane YS: 4 to 9 ms of a slow frame).

## Checks

`one.feel.page.12` to `.16`, `.18` (the proof goes out by itself once accepted, M1213, and that is a way home like any other), and `one.feel.home.1` and `.2`.

## Not done

On the floor the words can cover the end of the line under the headline, as they do for everything told of a card in the top row.

Nobody has seen it on a real Mac. Going from an accepted proof straight to an agent's screen shows no fold: the place is not in sight.
"Next" on an accepted proof (M1213) goes from proof to proof, so that piece is not seen going home either. Its light was on the sheet, and its line is in the room.
