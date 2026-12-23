# M1010: the stylesheet is split

`src/renderer/styles.css` was 13,456 lines, and nearly every change to the app edited it. It is now an
ordered list of `@import` lines for 65 files in `src/renderer/styles/`, each named for the surface it
styles. The largest is 553 lines (`theme.css`).

**Cut in place.** Each file is a contiguous run of the old one, and joined in order they are the old file
byte for byte. No rule moved, so a surface that was styled at two times has two files, as with
`first-run.css` and `onboarding.css`. Merging those would move rules past others and is separate work.

**Why a list of imports and not imports in `main.tsx`.** The order is the cascade. One list keeps it
readable in one place, keeps `tokens.css` last as before, and gives the checks one thing to follow.

**The built CSS is the same.** `scripts/compare-built-css.cjs` parses two builds and compares every rule
and declaration in order, with the at-rules around it. Before and after matched for the app and for the web
build. Only comments and blank lines differ.

**The checks read the whole set.** Twenty scripts that opened `styles.css` as text now call
`readStyles()` in `scripts/lib/styles.cjs`; without that, most of them would have passed over an empty
list. Proven by breaking one rule in each of several files and seeing red: a raw color and a raw font size
(`verify:styles` 1 and 4), an undeclared token (2), a page-wide `:has()` (`marks.has.1`), a changed motion
speed (`polish.tokens.1`), a removed contrast rule (`a11y.ink.1`), and a Command rule outside its block
(`appcmd.css.1`).

**New checks**, in `verify:styles`: no style file in `src` passes 1,500 lines (`split.size.1`); the list
holds only imports (`split.index.1`); every file is imported exactly once (`split.index.2`); no file ends
inside a rule or comment (`split.whole.1`); no split file imports
another (`split.nested.1`); `tokens.css` still loads after the list (`split.order.1`).

The `rd:` and `st:` comments stay in the files because several checks slice on them. `verify:meta` no
longer needs them (lane ZL, #279).

**Not covered.** `verify:styles` reads the split set, as it read the one file. A new `.css` file beside a
component is held to the length limit but not to the token rules.

Not tested: the Electron suites were not run here. Nothing was looked at in a window, because the built CSS is
the same.
