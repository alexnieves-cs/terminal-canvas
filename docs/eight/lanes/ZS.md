# ZS: Split the styling (M1010–M1019)

`src/renderer/styles.css` is 13,456 lines and almost every change to the app touches it. Two threads
cannot work beside each other while that is true.

**Done when**
- No style file is over 1,500 lines, and each is named for the surface it styles.
- **The CSS the build puts out is the same, rule for rule and in the same order, before and after.** Compare the built
  files with a script; a picture is not enough.
- The checks that read `styles.css` as text (23 scripts in `scripts/`) read the whole split set through
  one helper, `scripts/lib/styles.cjs`, and still catch what they caught. Prove two of them by breaking a
  rule and seeing red.
- A check fails when any style file passes 1,500 lines.

**Watch for**
- Order is meaning: `tokens.css` loads last and wins by order. Cut the file in place, in contiguous runs.
  Do not regroup rules in the same pull request.
- The `rd:` and `st:` comment fences are pinned by `verify:meta` (`streams.own.1`, `user-ready.1`). Both
  runs are finished, so the fences may go, with those checks updated. `verify-meta.cjs` is ZL's
  file: agree the edit with ZL first, or have ZL make it.
- `docs/product-rules.md` and `docs/load-bearing.md` cite the file by name.
- Do this first and merge fast. Everybody else is told not to touch `styles.css` meanwhile.
