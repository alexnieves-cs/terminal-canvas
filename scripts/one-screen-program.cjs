/* What verify-one-screen-hands.cjs runs in its terminal: prints numbered lines
   without stopping, reads whole lines from its keyboard, and writes down every
   resize it is told of. argv: the file to write to. */
'use strict'
const { appendFileSync } = require('node:fs')
const log = (o) => appendFileSync(process.argv[2], `${JSON.stringify(o)}\n`)
let n = 0
const timer = setInterval(() => { n += 1; process.stdout.write(`\x1b[3${n % 7 + 1}mL${String(n).padStart(6, '0')}\x1b[0m the quick brown fox\r\n`) }, 4)
process.stdin.setRawMode(true)
let line = ''
process.stdin.on('data', (d) => {
  for (const ch of String(d)) {
    if (ch !== '\r') { line += ch; continue }
    log({ line })
    if (line === 'stop') { clearInterval(timer); process.stdout.write(`END${n}\r\n`) }
    line = ''
  }
})
process.on('SIGWINCH', () => log({ resized: [process.stdout.columns, process.stdout.rows] }))
log({ started: [process.stdout.columns, process.stdout.rows] })
