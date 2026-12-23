# M1051: a check is a file, not a line in a shared one

Two files stopped every lane from adding a check without a conflict.

**`package.json`.** `scripts/verify-all.cjs` now also runs any `scripts/verify-<name>.cjs` that no `verify:`
script runs, as `verify:<name>`. It runs as plain node unless it has the line `// suite: electron` (a real
window) or `// suite: electron-node` (Electron's own Node). A line that only looks like one of those, or a
file name whose suite name `package.json` already uses for something else, stops the run. Every
`npm run verify:<name>` that existed still works; run a new one with
`npm run affected -- scripts/verify-<name>.cjs`.

**`verify-meta.cjs`.** Its checks moved, unchanged and in order, into eight files under `scripts/meta/`. The
runner loads every file there, so a lane adds a check by adding a file. A part that throws, exports the wrong
thing, returns a promise or adds no check is red under its own name.

`npm run affected` treats the parts as scripts of `verify:meta`. Check 19 now also fails when a
`verify-*.cjs` on disk is run by nothing, and pins the two files that have a suite's name and are not one.
Check 22 reads all the parts as one suite, so two of them cannot share an id.

**Compared:** the ids and results of the old file and the split one are the same list, plus the new checks.
**Watched failing:** a part that throws, one that adds nothing, an id used in two parts.
