# M1277: the app opens straight to its floor

With `labs.oneZoom` on, the 7.x canvas was laid out and painted whole, then the new window's code was asked for, then it
covered everything. Now the page is told before the first render that it will be covered (`canvas/one-first.ts`), so what
nobody will see is never drawn, and the window's code is on its way while the saved canvas is being read. The four things the
page asks of main before it starts are asked together.

With the switch off nothing changes but that last part.

**What can go wrong.** A page told it is covered, over which nothing comes, is blank. Two things give the canvas back: the
window's code failing to load, and five seconds without it. An error inside the window is `OneZoomHost`'s.
