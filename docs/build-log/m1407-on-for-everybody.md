# M1407: the app opens to your rooms

`labs.oneZoom` is on by default, on `dev`. Somebody who has never opened the app lands on the floor with the first
card (M1291). Somebody with work on a canvas lands on the floor with their canvas offered as rooms (M1302). Anybody who
switched it off before keeps it off.

**Going to the canvas and back.** "Back to the canvas" turns the switch off, and the next launch opens there too. Until
now the way back was a switch in Settings, which was enough for people who had turned it on themselves. The View menu now has
**Your Rooms** and **The Canvas**, in both windows, and the canvas's own View button has **Your Rooms**. Every way to the canvas says that the rooms give out no new work until
the person goes back: what hands work from one agent to the next is part of the window, and stops with it.

**The words.** The new window said "the current app" for what it covers. It is the canvas, and is called that now. The
switch is "Show your rooms" and no longer says that it changes nothing you can see.

**What fails quietly**

- The renderer knows a switch's default before it has read the settings. With this one on by default, a person who went back to
  the canvas would see the window come and go at every launch. `useLabs` starts with it off and waits for the answer
  (`one-on.flash.1`). If no answer comes the canvas shows.
- The checks of the canvas would be looking at an app that is not drawn. They launch with `TC_ONE_ZOOM=0`, set in `launchApp`,
  the panels harness, `verify-canvas` and `shot`. Like `TC_FULL` it is a default and is never stored, so a check of the
  new window turns the switch on and has it.
- With that in every harness, nothing would notice a launch that opens to neither. `verify-one-on` launches as a person
  does, on a clean machine.

Also here: the end of a folded password in an old encoding, before a full stop or a colon, is hidden again (M1406 gave it up).

The phone's page took a port without asking whether it was free, so turning it on failed now and then with "another program is
using port". It looks first. A check of it failed in this pull request; 2 of 40 runs here did before, none of 80 after.

**Not done**

- A header right after a folded password goes with it when no space stands after its colon (`X-Request-ID:z`).
- A settings file that cannot be read counts as never touched, as it always did, so it opens the rooms with the first card and
  does not say that the file could not be read.
- The rooms should go on while the canvas is in front. The runner, the lead and the rule that accepts would have to live outside
  the window, and main asks the same switch whether a rule may accept. Wave 3.
- The web page's demo is still a tour of the canvas, so it turns the switch off. The guide and the README still describe the
  canvas. Both are wave 3's, before the release.
- 7.x's own setup card waits on the canvas for somebody who goes there first.
