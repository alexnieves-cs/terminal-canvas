# M827: the demo opens with a one-minute tour (ST2)

The user-ready run's item ST2, done in lane ST. A first visit to the live demo plays a tour: a
caption card at the bottom left, five steps over about a minute, while the tour drives the app the
way a person would. A visitor who clicks nothing still sees an agent ask, a jump and a review, and
the tour ends on a card with **Get the Mac app**, **How to install** (the site's install section)
and **Keep exploring**.

1. What the page is.
2. An agent that stops to ask moves under **Needs you** (ringed). The step waits, up to 8 seconds,
   until one is asking, because the scripted agents only ask now and then.
3. **⌘J** jumps to the next agent that needs you: the tour sends the app's own shortcut.
4. The inspector's **Changes** tab for Claude in recipe-export: four files, +128 −34.
5. **Open review**: the app's own review node opens, and the first file's diff shows.

**Demo-only, by rule.** The launch freeze covers anything the Mac app builds, so nothing under
`src/renderer` changed. The tour (`src/web/demo-tour.ts`) sends the app's shortcuts and clicks its
buttons by their visible names; a button the app moves makes that step skip its click, never throw.
The review is real because the fake bridge now answers the `review` doors (`panel`, `baseline`,
`at`, `diff`) for one panel with one invented change (`src/web/demo-review.ts`), the same size the
cast's Changes panel already prints, so the canvas and the review agree. Every other panel still
answers `never-started`.

**The visitor is in charge.** Skip, Escape, or any real click, key or scroll outside the card ends
it at once (`isTrusted`, so the tour's own synthetic keys do not count). It plays once per browser
(`localStorage` `tc-demo-tour`); the demo strip gains **Replay tour**. Reduced motion keeps the
steps and drops the animation. `?tc-tour=off` skips it. Captions name no counts or live states,
because the scripted agents keep moving.

Checks: `verify:demo` `demo.review.1` (the review answers and their size against the cast) and
`demo.tour.1` (the steps, the Install end, src/web only, no em dash); `scripts/demo-smoke.cjs`
`smoke.tour.0`–`3` in a real browser (it opens, a real click ends it, left alone it opens a review
with a diff and ends at Install with no notice, and it plays once). A fresh-context critic looked
at screenshots of every step at desktop and phone widths before merge.

From the critic's notes: the ⌘J caption now says what the app's queue really holds (whoever has
waited longest: a question, a permission request or a failure), the card is opaque, the canvas's
off-screen "needs you" arrows and (on a phone) the demo strip are hidden while the tour runs, and on
a phone step 2 rings nothing rather than the folded list's tiny pill. Left for after the freeze: the
app's own copy the critic called jargon in the inspector ("Reattached", "pid"), and fitting the
ringed panel into a phone's view, both of which are renderer changes.
