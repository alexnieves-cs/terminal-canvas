/* M818 (GD6). Re-take every picture in docs/assets/screens/ that comes from
   the app, in one command, so a release can refresh them with no hand step.

   Before this, docs/assets/CAPTURE.md listed three recipes (the browser demo,
   the desktop app with stand-in agents, one shot-harness scene) and a person
   ran them after a change a visitor would see. Nobody did after a restyle,
   and the guide kept showing the old look with nothing red anywhere. The
   recipes are unchanged: this runs them in the one order that works and
   copies the shot scene into place.

     node scripts/guide-shots.cjs          build, then re-take all six
     GUIDE_SHOTS_DRY=1 node scripts/...    print the steps, run nothing

   The order is load-bearing: build:web empties out/web, which build:studio
   then fills with the kits, so the demo pictures are taken before the app
   ones (CAPTURE.md says the same). `approval.png` and `concepts.svg` are not
   captures from a recipe and are left alone.

   Mac only, like `npm run shot`: the shot scene runs the Mac Electron binary.
   .github/workflows/guide-shots.yml runs it on a release pull request.
   Not a verify suite: it needs a display and a build. */
'use strict'
const { execFileSync } = require('node:child_process')
const { copyFileSync, mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')

const ROOT = resolve(__dirname, '..')
const SCREENS = join(ROOT, 'docs/assets/screens')
const ELECTRON = join(ROOT, 'node_modules/.bin/electron')
const shotDir = mkdtempSync(join(tmpdir(), 'tc guide shots '))
// A shell that exports it (VS Code's) makes Electron a plain node.
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

// What this re-takes, and what it leaves alone on purpose. verify:meta
// gd6.shots.1 reads both lists as text: a picture the guide or README shows
// must be in one of them, so a new picture cannot slip outside the refresh.
const MADE = ['decisions.png', 'canvas.png', 'sessions.png', 'palette.png', 'watch.jpg', 'command.png', 'wires.png', 'onboarding.png']
// approval.png is the last visual-check golden (CAPTURE.md); no recipe paints it.
const KEPT = ['approval.png']

/** Each step: [what it makes, command, args, extra env]. */
const STEPS = [
  ['decisions.png, canvas.png, sessions.png, palette.png, watch.jpg: the browser demo', 'npm', ['run', 'build:web']],
  ['', ELECTRON, ['scripts/readme-shots.cjs']],
  ['command.png, wires.png: the desktop app with stand-in agents', 'npm', ['run', 'build']],
  ['', 'npm', ['run', 'build:studio']],
  ['', process.execPath, ['scripts/readme-app-shots.cjs']],
  ['onboarding.png: the shot harness', 'npm', ['run', 'shot'], { SHOT_ONLY: 'rd-onboarding', SHOT_DIR: shotDir }],
]

for (const [what, cmd, args, extra] of STEPS) {
  if (what !== '') console.log(`\n== ${what}`)
  console.log(`$ ${[cmd, ...args].join(' ')}`)
  if (process.env.GUIDE_SHOTS_DRY === '1') continue
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: { ...env, ...extra } })
}
if (process.env.GUIDE_SHOTS_DRY !== '1') copyFileSync(join(shotDir, 'rd-onboarding.png'), join(SCREENS, 'onboarding.png'))
console.log(`\nguide pictures re-taken in ${SCREENS}`)
