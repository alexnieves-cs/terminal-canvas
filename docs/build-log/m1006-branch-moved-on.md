# M1006: a room can record that the branch moved on

A room's record gets one new event, `updated`: the branch the work goes into moved on, and the app
brought that into the work. What was checked is no longer what would land, so the work goes back to
be checked again, or to its builder first when both sides changed the same lines. A room can also be
stopped: then the lead starts nothing new in it and no rule accepts. What blocks a piece of work can be told
in 600 characters now, up from 200.

**Why the lead lands it.** The floor (`one/floor/facts.ts`) and the proof (`one/proof/hops.ts`) each
switch over every kind of event with no default, on purpose, so that a new kind cannot be drawn as
nothing. The event and those two lines only compile together, and the three places belong to three
lanes. ZH wrote it, as part of its second pull request; this lands that piece alone, and nothing
records the event until ZH's own part is in.
