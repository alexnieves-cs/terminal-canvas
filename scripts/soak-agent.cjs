/* M869 (RL6). AN AGENT'S TURN, OVER AND OVER, FOR THE SOAK'S "work" PROFILE.

   Run inside a soak terminal as `node soak-agent.cjs <recording> <repo>`.
   Each turn replays a REAL agent TUI's bytes at their recorded pace (the
   Claude Code recording in scripts/fixtures/agent-bench, captured from the
   CLI in a real PTY, so the alternate screen, the cursor dance, the title and
   the bell are the CLI's own), then does what an agent's turn leaves behind:
   it edits a file in the repo the terminal is in, commits it, and prints the
   diff stat. The review node the soak opens on this terminal therefore has a
   diff that changes all run long, which is the review path being soaked.

   No model, no key and no network: the soak measures the app, and a vendor's
   latency or outage would only make the run measure them instead.

   stdin is raw so the terminal's own replies to the recording's queries are
   not echoed back as noise; Ctrl-C (the soak's idle phase sends one) ends it. */
'use strict'
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { execFileSync } = require('node:child_process')

const [recording, repo] = process.argv.slice(2)
const events = JSON.parse(readFileSync(recording, 'utf8')).events
/* How many lines work.md keeps: enough for a diff with some body to it. */
const WINDOW = 24
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

if (process.stdin.isTTY) process.stdin.setRawMode(true)
process.stdin.on('data', (d) => { if (d.includes(3)) { process.stdout.write('\x1b[?1049l\x1b[?25h\r\n'); process.exit(0) } })

;(async () => {
  for (let turn = 1; ; turn++) {
    let last = 0
    for (const e of events) {
      await sleep(Math.max(0, e.at - last))
      last = e.at
      // Only the CLI's output: the recording also logs what was typed and
      // labels, which a terminal never received as output.
      if (typeof e.out === 'string') process.stdout.write(e.out)
    }
    // Leave the TUI's alternate screen, the way the CLI does on exit, so the
    // turn's work lands in the scrollback like a real session's would.
    process.stdout.write('\x1b[?1049l\x1b[?25h\r\n')
    try {
      // A rolling window, never an ever-longer file: the review node diffs
      // against the start, and a diff that grew all run would be growth the
      // soak put there itself, which its DOM and heap limits would then
      // (rightly) call a leak. The diff changes every turn and stays one size.
      const lines = readFileSync(join(repo, 'work.md'), 'utf8').split('\n').filter(Boolean).slice(-WINDOW + 1)
      writeFileSync(join(repo, 'work.md'), `${[...lines, `turn ${turn} at ${new Date().toISOString()}`].join('\n')}\n`)
      execFileSync('git', ['add', '-A'], { cwd: repo })
      execFileSync('git', ['-c', 'user.name=soak', '-c', 'user.email=soak@localhost', 'commit', '-qm', `turn ${turn}`], { cwd: repo })
      process.stdout.write(execFileSync('git', ['diff', '--stat', 'HEAD~1'], { cwd: repo, encoding: 'utf8' }).replace(/\n/g, '\r\n'))
    } catch (e) { process.stdout.write(`turn ${turn}: ${String(e.message || e).split('\n')[0]}\r\n`) }
    await sleep(4000)
  }
})()
