/* Run with: node scripts/verify-night-figures.cjs
   RL8 (M863). The slow-Mac figure and the night's summary, in the plain
   tier. verify:slow-mac needs the real app, so it runs nightly; what it
   stands on (filed in the Electron tier, the 4x throttle, and the printer
   that puts its figures on the night's run page) is checked on every PR. */
'use strict'
const { readFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')
const F = require('./night-figures.cjs')

const pkg = JSON.parse(read('package.json')).scripts
const slow = read('scripts/verify-slow-mac.cjs')
ok('night.slow-mac.1 verify:slow-mac is a nightly Electron-tier suite that throttles the renderer 4x and checks the throttle took',
  /ELECTRON_RUN_AS_NODE=1/.test(pkg['verify:slow-mac'] ?? '') && /verify-slow-mac\.cjs/.test(pkg['verify:slow-mac'] ?? '') &&
  /const RATE = 4\b/.test(slow) && /Emulation\.setCPUThrottlingRate/.test(slow) && /slow-mac\.throttle\.1/.test(slow), pkg['verify:slow-mac'])

// Every figure the printer looks for is one some suite measures: a renamed
// MEASURE id would leave "not measured tonight" every night, with no red.
const sources = ['verify-slow-mac', 'verify-first-run-walk', 'verify-a11y-first-run', 'verify-hostile'].map((f) => read(`scripts/${f}.cjs`)).join('\n')
const missing = F.FIGURES.map(([id]) => id).filter((id) => !sources.includes(`'${id}'`) && !sources.includes(`"${id}"`) && !sources.includes(`\`${id}`))
ok('night.figures.1 every figure the night prints is an id a suite measures', missing.length === 0, JSON.stringify(missing))

const log = [
  'noise', 'MEASURE {"rate":4,"id":"slow-mac.walk","ms":3087,"steps":8,"reached":"review"}',
  'MEASURE {"rate":4,"id":"slow-mac.pan","panels":20,"frames":120,"medianMs":33.4,"p95Ms":216.7,"maxMs":1299.9}',
  'MEASURE {"rate":4,"id":"slow-mac.echo","ms":null}', 'MEASURE {not json'
].join('\n')
const t = F.table(log)
ok('night.figures.2 the printer turns MEASURE lines into a table, says when a figure was not measured, and skips a broken line',
  /\| First run at 4x: time waiting on the app, launch to the diff \| 3087 ms, 8 steps \|/.test(t) && /216\.7 ms \(median 33\.4\)/.test(t) &&
  /\| no echo \|/.test(t) && /not measured tonight/.test(t), t)

const wf = read('.github/workflows/verify-full.yml')
ok('night.figures.3 the night prints its figures to the run page, after the harness and whether or not it passed',
  /if: always\(\) && env\.REAL == 'true'\n\s+run: node scripts\/night-figures\.cjs verify\.log >> "\$GITHUB_STEP_SUMMARY"/.test(wf) &&
  wf.indexOf('night-figures.cjs') > wf.indexOf('npm run verify 2>&1 | tee verify.log'), null)

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
