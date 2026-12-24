# M1291: a new person sees one thing to do, and their first room starts from it

*Lane YF, 2026-12-24. Behind `labs.oneZoom`.*

With the new window on and nothing in it, the floor said "No rooms yet". Now it shows a picture of a small city with
its name missing, the sentence that would fix it, and one button: **Ask for it**. The button makes the practice
project (M1290), asks the lead with that sentence, and goes into the room, where the plan waits for Start.

- **Who sees it.** Somebody with no rooms, no panels and no tasks, who never had a room on this computer and never
  pressed "Not now". `new-here.ts` holds that rule and nothing else, and lane YO, which shows a 7.x person their old
  work, asks it first. It does not ask whether they used 7.x: everybody who can turn the new window on has been
  through 7.x's setup. So somebody with work in one workspace can meet the card in an empty one, until "Not now" or a first room.
- **No Claude Code, or signed out.** The card becomes that step: one line to copy, and it looks again by itself when
  the window comes back to the front. A `claude` in `~/.local/bin` is named by its path: its installer does not put
  that folder on PATH, so Terminal may not know the short name. A sign-in it cannot see (a key, a cloud account) is passed with "I am signed in".
- **Your own project** is one press from the start. It puts the cursor in the prompt and says what is safe about it.
- **Nothing is spent without a press.** Ask for it uses a little of the person's plan or key, Start uses more, and the card
  says so before the first.
- The floor's own empty words are hidden by `first.css` while the card is up, so one thing is said once.

**In the built app, with real agents.** `scripts/one-first-live.cjs` opens a profile that was never used, presses what
a person would press, and stops when a change is accepted. It says yes to an agent only from a short list of programs
on files in its own folder; the project's own scripts and tests run as written. (The run below came before that list; it said yes to more.) The one full run so far took 93 seconds from the card to
Accepted (Claude Code 2.1.357, on Linux, with a script pressing at once). A person reads as well, and needs longer.
Five timed runs with the middle one come with a later milestone. The breaker found no fault in that run, so
the room showed an attempt that held and not a repair.

**Not here yet.** With no Claude Code there is an honest next step but nothing to watch: the practice room comes
next. Nothing marks the first plan, the first permission or the first proof as new to you either.

**Checks.** `scripts/verify-one-first-way.cjs`: who sees the card, what each state of the computer shows, that nothing
starts without a press, that two presses make one project, that a refusal is said out loud, that "Not now" lasts,
and that somebody who opened another workspace meanwhile is not taken out of it.

**A limit.** In a window under about 480 points high the card's button is below its edge, and the card scrolls.
