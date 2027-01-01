# M1277: the app opens straight to its floor

With `labs.oneZoom` on, the 7.x canvas was laid out and painted whole, then the new window's code was asked for, then it
covered everything. Now the page is told before the first render that it will be covered (`canvas/one-first.ts`), so what
nobody will see is never drawn, and the window's code is on its way while the saved canvas is being read. The four things the
page asks of main before it starts are asked together.

The startup splash lay over all of it for 2.8 s, two of them over a floor that was ready. It leaves when the floor is
drawn (or when there are words in its place), in its usual quarter of a second, and what is pressed meanwhile reaches the
floor. If the floor never comes the splash ends by itself, as it always did.

With the switch off nothing changes but that the four things are asked together.

**What can go wrong.**

- A page told it is covered, over which nothing comes, is blank. Three things give the canvas back: the window's code failing
  to load, an error in the window (`OneZoomHost`, whose words are drawn in the canvas), and five seconds without it. Without
  a workspace to show the page is not told at all.
- What was never laid out may have no size. Chromium lays a left-out part out when it is measured, except below a
  `display: contents` that was never drawn, and a terminal's host stands below one (`.pf__keep`). It measured 0 by 0: terminals
  kept running through a quit or a crash came back two columns wide, and every program in one was told so. So before a
  terminal is opened in a box without a size, the app is put back, laid out and left out again in one task (`layOut`,
  `terminal/create-terminal.ts`). Writing the style rule another way also made it right, by luck, until the rule changed.

`verify-one-speed-open.cjs` opens the app again over running terminals and reads their size, and lets the window fail, and
reads when the splash gave way.
