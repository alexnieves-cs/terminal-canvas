#!/usr/bin/env node
/* RL8 (M863). THE NIGHT'S FIGURES, PRINTED.

   Usage: node scripts/night-figures.cjs verify.log >> "$GITHUB_STEP_SUMMARY"

   The Electron suites print their figures as MEASURE lines, which sit in a
   log of thousands of lines nobody opens on a green night. This picks the
   ones a person would ask "has it got slower?" about (the slow-Mac figure
   and the first-run walks) and prints them as a Markdown table, so the
   night's run page shows them. It reads the log and prints; it never fails
   the run: a night without a figure says so in the table. */
'use strict'
const { readFileSync } = require('node:fs')

// The figures, in the order a person reads them: id prefix, what it is, and
// which fields of the MEASURE line to show.
const FIGURES = [
  ['slow-mac.throttle', 'Renderer slowed (the same loop, slow vs fast)', (m) => `${m.ratio}x`],
  ['slow-mac.walk', 'First run at 4x: time waiting on the app, launch to the diff', (m) => `${m.ms} ms, ${m.steps} steps`],
  ['slow-mac.pan', 'Pan at 4x, 20 terminals: frame interval p95', (m) => `${m.p95Ms} ms (median ${m.medianMs})`],
  ['slow-mac.zoom', 'Pinch-zoom at 4x, 20 terminals: frame interval p95', (m) => `${m.p95Ms} ms (median ${m.medianMs})`],
  ['slow-mac.echo', 'Typing at 4x: a line to its echo, a frame later', (m) => m.ms === null ? 'no echo' : `${m.ms} ms`],
  ['fr-walk.wait', 'First run (full speed): time waiting on the app', (m) => `${m.ms} ms`],
  ['fr-walk.steps', 'First run: steps from launch to reviewed', (m) => `${m.steps}`],
  ['fr8.kbd.keys', 'First run by keyboard only: keys pressed', (m) => `${m.keys}`],
  ['hostile.large-repo.reply-to-diff', '100,000-file repository: Start task to the diff', (m) => `${m.ms} ms`]
]

function figuresOf(log) {
  const seen = new Map()
  for (const line of log.split('\n')) {
    const at = line.indexOf('MEASURE {')
    if (at < 0) continue
    let row
    try { row = JSON.parse(line.slice(at + 'MEASURE '.length)) } catch { continue }
    if (typeof row.id === 'string') seen.set(row.id, row) // the last one wins
  }
  return FIGURES.map(([id, what, show]) => {
    const row = seen.get(id)
    let value = 'not measured tonight'
    if (row !== undefined) { try { value = show(row) } catch { value = 'unreadable' } }
    return { id, what, value }
  })
}

function table(log) {
  const rows = figuresOf(log)
  return ['### The night\'s figures', '', '| Figure | Tonight |', '|---|---|', ...rows.map((r) => `| ${r.what} | ${r.value} |`), ''].join('\n')
}

module.exports = { figuresOf, table, FIGURES }

if (require.main === module) {
  let log = ''
  try { log = readFileSync(process.argv[2] ?? 'verify.log', 'utf8') } catch { /* no log: every figure says so */ }
  process.stdout.write(`${table(log)}\n`)
}
