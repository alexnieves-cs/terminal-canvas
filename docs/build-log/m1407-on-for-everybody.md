# M1407: the app opens to your rooms

`labs.oneZoom` is on by default, on `dev`. Somebody who has never opened the app lands on the floor with the first
card (M1291). Somebody with work on a canvas lands on the floor with their canvas offered as rooms (M1302). Anybody who
switched it off before keeps it off.

**Going to the canvas and back.** "Back to the canvas" turns the switch off, and the next launch opens there too. Until
now the way back was a switch in Settings, which was enough for people who had turned it on themselves. The View menu now has
**Your Rooms** and **The Canvas**, in both windows, and leaving says so once.

**The words.** The new window said "the current app" for what it covers. It is the canvas, and is called that now. The
switch is "Open to your rooms" and no longer says that it changes nothing you can see.

**What fails quietly**

- The renderer knows a switch's default before it has read the settings. With this one on by default, a person who went back to
  the canvas would see the window come and go at every launch. `useLabs` starts with it off and waits for the answer
  (`one-on.flash.1`). If the settings cannot be read the canvas shows.
- The checks of the canvas would be looking at an app that is not drawn. They launch with `TC_ONE_ZOOM=0`, set in `launchApp`,
  the panels harness, `verify-canvas` and `shot`. Like `TC_FULL` it is a default and is never stored, so a check of the
  new window turns the switch on and has it.
- With that in every harness, nothing would notice a launch that opens to neither. `verify-one-on` launches as a person
  does, on a clean machine.

**Not done**

- The web page's demo is still a tour of the canvas, so it turns the switch off. The guide and the README still describe the
  canvas. Both are wave 3's, before the release.
- 7.x's own setup card waits on the canvas for somebody who goes there first.
