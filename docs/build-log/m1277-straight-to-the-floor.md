# M1277: the app opens straight to its floor

With `labs.oneZoom` on, the 7.x canvas was laid out and painted whole, then the new window's code was asked for, then it
covered everything. Now the page is told before the first render that it will be covered (`canvas/one-first.ts`), so what
nobody will see is never drawn, and the window's code is on its way while the saved canvas is being read. The four things the
page asks of main before it starts are asked together.

With the switch off nothing changes but that last part.

**What can go wrong.**

- A page told it is covered, over which nothing comes, is blank. Three things give the canvas back: the window's code failing
  to load, an error in the window (`OneZoomHost`, whose words are drawn in the canvas), and five seconds without it. Without
  a workspace to show the page is not told at all.
- What is never laid out has no size. The rule that leaves the app out named the app and each panel in it, and a panel left
  out twice measured 0 by 0: terminals kept running through a quit or a crash came back two columns wide, for good, and every
  program in one was told so. The rule names one or the other now.

`verify-one-speed-open.cjs` opens the app again over running terminals and reads their size, and lets the window fail.
