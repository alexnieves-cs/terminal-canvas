# M1293: the first room says one line at each new thing, and draws your name with the change you accepted

*Lane YF, 2026-12-24. Behind `labs.oneZoom`.*

Somebody in their first room meets a plan, a permission, an agent that breaks another's work, and a proof, in about
two minutes and with nothing to read first. Now each says one line where it is met, and never again:

| When | Where | What |
|---|---|---|
| a plan waits | over Start | Nothing is built until you press Start. You can change the plan first. |
| an agent asks | under its question | The agent waits until you answer. To be asked less, choose “Ask if risky”. |
| an agent breaks | under the plan's steps | Bram did not build this. Its job is to break it. |
| it broke | under the plan's steps | Bram broke it, so it went back to Ada. This is what the checking is for. |
| the first proof | over Accept | This change is not in your project yet. Accept puts it there. |

The advice about being asked less is left out when “Ask if risky” would ask too, and nobody is said to have broken work
that went back for another reason. A line goes when the thing it is about is over. There is nothing to close and nothing waits for it. Only the first
room on this computer is explained, whether it came from the card or from your own words (after “Not now” too), and `tc-first-steps` keeps how far
it got. Somebody whose rooms are already there when the window
first reads them is told nothing.

When all the work in the practice project is accepted, the room offers **See it working**: the picture from the first card, drawn
by the project as it is now, with the name under it. Then a field for your own name, and one press to start on your own project.
The project's script was changed by agents, so it runs on that press and not before (`practice:picture`, M1290).

- **The lines stand inside other lanes' parts** (the plan, the question, the proof) through a portal, so they take room there and
  cover nothing, and those parts did not have to change. `Beside` looks for the place only while there is something to say.
  If a part renames the class it stands in, the line is not shown; `verify-one-first-hints` goes red.
- `src/web/try/?first` is the practice page with no rooms yet, to look at the first ten minutes without an agent.

**Checks.** `scripts/verify-one-first-hints.cjs` drives a whole first room, from the sentence to Accept, in the real window with
scripted agents. `verify-one-first-way` 17 and 18 are the picture.
`scripts/verify-one-first-lines.cjs` asks what is said in every state a room can be in.

`npm run affected` now knows the practice page as a way into the app, and `one-first-live.cjs` can read before it presses
(`TC_LIVE_READ`), so that a timed run is nearer to a person's.

**Known.** The proof's line also stands there while Accept is off for a reason of its own (the proof says which), and while
you write what to send back.
