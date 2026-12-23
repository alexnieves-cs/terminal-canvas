# M1050: the CSS comment fences are no longer required

Lane ZS is cutting `styles.css` into files. Three `verify:meta` checks (`rd-own.1`, `streams.own.1`,
`user-ready.1`) required every finished lane's `rd:` or `st:` comment fence to stay in it. They no longer do.

The fences were also how the edit hook kept a lane out of the rest of the file. The hook now refuses every
renderer stylesheet to a lane of a finished run, and `styles.hook.1` runs the hook to prove it: finished
lanes are refused, and only the live lane that owns `styles.css` may edit it. `affected.glb.1` accepts any
stylesheet under `src/renderer`.

Other suites still slice a block out of `styles.css` by its fence (`verify:polish`, the `verify:rd-*` ones).
They are lane ZS's.
