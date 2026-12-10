#!/usr/bin/env node
/* M885 (IN5). The release train's pure parts: which runs let a sha through,
   and what the pull request into main says. The network half (branch and
   pull request) runs only in release-train.yml; verify:meta train.1 pins that
   file's shape. */
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { gate, prBody } = require('./release-train.cjs')

const SHA = 'a'.repeat(40)
const OTHER = 'b'.repeat(40)
const run = (o) => ({ id: 1, html_url: 'https://x/1', head_sha: SHA, status: 'completed', conclusion: 'success', event: 'workflow_dispatch', ...o })

{
  const both = gate(SHA, [run({ id: 11 })], [run({ id: 22, event: 'schedule' })])
  const noSoak = gate(SHA, [run()], [])
  const smokeOnly = gate(SHA, [run()], [run({ event: 'pull_request' })])
  const otherSha = gate(SHA, [run({ head_sha: OTHER })], [run()])
  const red = gate(SHA, [run({ conclusion: 'failure' })], [run()])
  const running = gate(SHA, [run()], [run({ status: 'in_progress', conclusion: null })])
  ok('train.gate.1 a sha passes only with a green full harness AND a green real soak on exactly that sha; a missing soak, the pull-request smoke, another sha, a red run and a running one each refuse, naming what is missing',
    both.ok && both.verifyFull.id === 11 && both.soak.id === 22 &&
    !noSoak.ok && /soak/.test(noSoak.missing.join()) && !/verify-full/.test(noSoak.missing.join()) &&
    !smokeOnly.ok && /smoke does not count/.test(smokeOnly.missing.join()) &&
    !otherSha.ok && /verify-full/.test(otherSha.missing.join()) &&
    !red.ok && !running.ok,
    JSON.stringify({ noSoak: noSoak.missing, smokeOnly: smokeOnly.missing, otherSha: otherSha.missing }))
}

{
  const body = prBody({ version: '9.9.9', notes: '# Terminal Canvas 9.9.9\n\nA fix.\n', sha: SHA, verifyFull: run({ id: 11, html_url: 'https://x/11' }), soak: run({ id: 22, html_url: 'https://x/22' }) })
  ok('train.body.1 the pull request leads with the user-facing notes, adds an upgrade note (Homebrew and the DMG), names the candidate sha and both runs, and says to merge with a merge commit',
    body.startsWith('# Terminal Canvas 9.9.9') && /## Upgrading/.test(body) && /brew upgrade --cask terminal-canvas/.test(body) &&
    body.includes(SHA) && body.includes('https://x/11') && body.includes('https://x/22') && /merge commit, not a squash/.test(body),
    body.slice(0, 200))
}

console.log('\n' + '='.repeat(60))
const failed = results.filter((r) => !r.pass)
console.log(`${results.length - failed.length}/${results.length} passed`)
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
process.exit(failed.length ? 1 : 0)
