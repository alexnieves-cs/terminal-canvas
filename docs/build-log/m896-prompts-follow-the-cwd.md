# M896: the palette's project prompts follow a `cd` made while it is open, and 117 checks its own wait

Found by the 6.6.0 candidate's full run (dev 67abac5, run 48643804305 attempt 1): one red,
`verify:panels:shell 117 project prompts are read from where the panel IS, not where it started`,
with nothing in the detail but `false`. It had passed on the three full runs before it on the
same app code.

## Cause

Two things, one in the app and one in the check.

**The app.** `canvas/useMainRows.ts` read the captured panel's prompts once per palette open
(and when the captured panel changed). The panel's live cwd comes from main polling tmux on a
tick, so a `cd` followed quickly by ⌘K opened on the old directory, and the palette kept the old
project's prompts until it was closed and opened again. A person sees "this project has no
commands", which is the silent shape check 117 exists to catch.

**The check.** 117 waited up to 15 s for the inspector to show the new cwd but never checked
that the wait succeeded, and it gave the `cd` and the click once. Check 116, beside it, already
records both traps (a `cd` typed while the login files still run is eaten; a click that lands
mid-respawn selects nothing) and re-gives the pair. 117 did not, so a slow shell start ran the
wait out silently and the palette captured whatever panel was selected before.

## Fix

- **App:** while the palette is open, a change of the captured panel's live cwd reloads its
  prompts (the live store fires only on a real change; the reload runs only for the captured
  panel, and only when the directory differs from the one the rows were read from).
- **Check:** 117 waits for the new cwd AND for this panel to be the selected one, re-gives the
  `cd` and the click every 6 s up to 25 s as 116 does, fails on its own wait, and its detail now
  names the panel, whether the cwd landed, the retries, the last inspector read and how many
  palette rows there were.
