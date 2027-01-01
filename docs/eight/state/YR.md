# YR: replay

**Done**
- M1210: `state.decide`, the one door for accept, send back, allow and deny from outside the window (`main/decide.ts`, `one/proof/decide-door.tsx`). See its build log for how to use it.
- M1211: `lane.history` and `one/proof/history.ts`, every file of a change at every step, ending on exactly what git has.
- M1212: the slider and player on the proof (`Walk.tsx`, `use-history.ts`, `stops.ts`, `FileSheet.tsx`). Look at it at `/one-proof/` in `npm run dev:web`.
- M1213: the proof at a glance, the next waiting work after Accept, and going out by itself when nothing waits.
- M1214: the files and checks on the proof are YD's `<Depth>` (`Made.tsx`, `as-change.ts`).
- M1215: what an agent did in its browser as steps (`browse.ts`, `Page.tsx`). It shows nothing until YB's #341 writes the rows.

**Next**
- Try the browser steps once with a real agent, after #341.
- In low windows the slider is drawn above the files and comes after them in Tab order.

**Blocked**
- Nothing.

**By hand**
- Nothing yet has pressed the door in the packaged app.
