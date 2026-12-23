# M1040: the One zoom switch, its tokens and its faces

The first piece of [lane ZM](../eight/lanes/ZM.md): what every other lane of the One zoom run waits on.

**The switch.** `labs.oneZoom`, off, in Settings under *More surfaces* as "Try the new design (unfinished)".
Read it with `useLab('oneZoom')`. It is not an extra: Full mode turns every extra on, and the harnesses run
in Full, so an extra would have put the unfinished app in front of both. Turning it on changes nothing yet,
and its description says so. The lane that puts the first surface behind it changes that sentence.

**The tokens.** `src/renderer/eight/tokens.css`: color, type, spacing, corners, lift and motion, under
`[data-eight]`. Every name starts `--z-`. Put the attribute on a surface's root; it follows the app's theme,
or `data-eight="light"` and `"dark"` hold one. Increase contrast and Reduce Motion are answered in the token
file, so a part built from the tokens gets both.

**The colors of state.** `palette.ts` maps the app's own Tone to a *mark* (build, check, need, done, fail,
idle). It is not a second set of states. What it adds is the job: in a room one working agent builds while
another checks, and only the room knows which.

**The faces.** Google Sans Flex (weight and roundness) and Google Sans Code, Latin and Latin Extended,
about 170 KB. Both are SIL OFL 1.1 with no reserved name. The license has to travel with every copy, and
the app was not shipping the ones for the faces it already had: all of them now go into the built app under
`licenses/fonts`.

**Changed from the prototype.** Its quiet gray failed AA on the tinted papers in dark (4.46 on `tone`, 3.44
on `selected`) and its second ink was at 4.54 on the brightest ground, so both moved a little. The token
file says which text may sit on which paper, and `eight.contrast.1` checks each pair in both themes.

**Not tested here:** the license files inside a packaged Mac app. `release.yml` builds that.
