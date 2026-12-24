# M1008: the first full Mac run of wave one

The full harness ran on a Mac over dev at `f7537e0e`: 146 of 149 suites passed. In all three the check was wrong, not the app.

- **`one-floor-zoom` zoomed into somebody else's screen.** It put a stand-in tile for Edda into the room, until the real ones were on dev. They landed in M1112, so the
  first tile was Dov's, and the camera went to Dov, rightly. The check now uses Edda's own tile and the button in it, so it covers the real ones.
- **`one-screen-view` `view.chat.12` read the room's record 300 ms after Hand back.** The record was right a moment later. It waits for it now, and so do 6, 7 and 7b.
- **`pty-manager` `17` counted a pause as a repeat.** A loaded Mac held the shell still for longer than the idle limit in the middle of the burst, so idle and busy again were
  both true. It now allows one more busy for each real pause in the output, and no state twice in a row. Without the dedupe it counts 42 repeats. The first version of this fix
  checked repeats alone, and a breaker showed that it passed on a state that flips with every read.

**Lesson.** A stand-in that says "until X is on dev" outlives X, because the pull request that brings X does not run the window suites. Search for the name you are about to make real.

**To run the window suites in the cloud container** (`node-pty` has no Linux build there): `npx node-gyp rebuild --nodedir=$(dirname $(dirname $(readlink -f $(which node))))` in
`node_modules/node-pty`, then `npx electron-vite build`, then `xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-<name>.cjs`. `pty-manager` has
some failures there, not always the same ones, that a Mac does not have.
