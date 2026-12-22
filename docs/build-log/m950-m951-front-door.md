# M950 and M951: the front door

Lane FD of the [finish run](../finish/RUN.md).

- **The demo** opens on Decisions with a finished task's receipt ready to read (`src/web/demo-decisions.ts`).
  The tour shows an ask, the receipt, its diff, Accept, the canvas with ⌘J, then turns the window over
  with the app's own ⌘⇧O and ends at Install. The demo's strip hides while the back shows, because the
  wind-back control is there.
- **The site, README and guide** say one thing first: run a team of agents, merge only what's proven.
  Decisions is the first picture on both, and the back of the window has its own.
- **`scripts/readme-shots.cjs`** takes `watch.png` last, after the turn has finished. A machine with no
  WebGL makes it stop with an error instead of saving a picture of the flat list.

Checked by `verify:demo`, `verify:links` and `node scripts/demo-smoke.cjs` (`smoke.tour.1` needs the
window turned over at the end).
