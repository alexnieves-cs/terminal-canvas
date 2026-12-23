/* Verifies the repository's RELEASE HYGIENE as values read off disk.
   Run with: npm run verify:meta

   Plain node, import-free beyond built-ins, no esbuild entry, no electron, no
   build — the same tier as verify:package, and first in the chain because it
   is the cheapest thing here that can be wrong.

   Everything this suite guards fails SILENTLY and LATE. A missing LICENSE does
   not break a build; it makes the work legally unusable, and the only symptom
   is a GitHub sidebar nobody on this side of the repository ever reads. A
   README that has drifted from the IPC contract does not fail a typecheck; it
   misleads the first engineer who trusts it. Prose has no compiler, so these
   are the compiler.

   THE CHECKS LIVE IN scripts/meta/, one file per subject (M1051). This file
   loads every .cjs there in name order and hands each the same small context,
   so a lane adds a check by adding a file and two lanes never edit one. A part
   exports a function; one that exports anything else, or throws, is a red
   check named for its file rather than a crash or a silence. */
'use strict'
const { readFileSync, existsSync, readdirSync } = require('node:fs')
const { join } = require('node:path')

const ROOT = join(__dirname, '..')
const read = (rel) => {
  const p = join(ROOT, rel)
  return existsSync(p) ? readFileSync(p, 'utf8') : null
}

// Strips `/* ... */` block comments (including doc comments, multiline) and
// `//` line comments out of TypeScript source, so a check can search CODE
// without matching a comment that mentions the same string. Checks 20 and 21
// below exist precisely because the real tree carries the string
// `credential:get`, the identifier fragment `.read(`, and the word `cipher`
// each exactly once — and all three occurrences are prose explaining why the
// thing they name must NOT appear in code. A bare substring search over the
// raw file would fail against the correct, current tree; stripping comments
// first is what lets the check match CODE syntax instead of English sentences
// that happen to contain the same characters.
//
// ONE alternation, not two chained `.replace()` calls, and the single pass is
// load-bearing rather than a style choice. A first cut ran block-stripping
// before line-stripping, on the reasoning that `/* // not a line comment */`
// would otherwise leave a dangling `*/` if line-stripping ran first. That
// reasoning is correct as far as it goes and misses the reachable case in the
// OTHER direction: a `/*` sitting inside an ordinary `//` comment (e.g.
// `// TODO: unwrap a /* block`) is invisible to a line-comment pass that
// hasn't run yet, so block-stripping-first opens a FAKE block there and
// consumes forward to the next real `*/` — and ipc.ts and ipc-contract.ts are
// dense with `/** ... */` doc comments, so that swallows a whole handler
// block, including real code, and the check reports a false PASS. A single
// alternated regex scans left to right and picks whichever comment form
// starts first at each position: reaching the `//` first consumes the rest of
// that physical line before any `/*` inside it is ever considered a
// delimiter, so the fake block can never open. Measured:
// `stripComments("// TODO: unwrap a /* block\ncredentialStore.read(x)\n/** next doc */\n")`
// now returns the real call intact, where the two-pass version returned only
// a blank line — the violation had vanished along with everything around it.
// What this does NOT close: a `//` or `/*` inside a STRING or template
// literal is still read as a real comment delimiter, because this is a
// regex stripper, not a tokenizer. None of the files these checks read
// contain such a literal today (verified by grepping for `http` in all of
// them and finding nothing) — recorded as the residual risk rather than
// something believed fixed.
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')

const { ok, results } = require('./lib/checks.cjs').createChecks()

const pkg = JSON.parse(read('package.json'))
const README = read('README.md') ?? ''
const CONTRACT = read('src/shared/ipc-contract.ts') ?? ''
const channels = [...CONTRACT.matchAll(/^\s+[A-Z_]+: '([a-z]+:[a-z-]+)'/gm)].map((m) => m[1])

const PARTS = join(__dirname, 'meta')
const ctx = { ROOT, read, stripComments, ok, pkg, README, CONTRACT, channels }
let loaded = 0
// A part that broke fails the run even under TC_ONLY, which hides its line.
let broken = 0
for (const file of readdirSync(PARTS).filter((f) => f.endsWith('.cjs')).sort()) {
  const before = results.length
  try {
    const part = require(join(PARTS, file))
    if (typeof part !== 'function') throw new Error('it must export one function that takes the context')
    const returned = part(ctx)
    // A promise would settle after the summary below is printed, so its checks
    // would be counted by nobody.
    if (returned && typeof returned.then === 'function') throw new Error('a part must be synchronous')
    loaded++
  } catch (error) {
    broken++
    if (process.env.TC_ONLY) console.log(`scripts/meta/${file} broke: ${error && error.message}`)
    ok(`meta.part.${file.replace(/\.cjs$/, '')} the part runs to its end`, false, String((error && error.stack) || error))
  }
  // TC_ONLY hides what it does not name, so an empty part is judged only without it.
  if (!process.env.TC_ONLY && results.length === before) ok(`meta.part.${file.replace(/\.cjs$/, '')} the part holds at least one check`, false, 'it added none')
}
const ignored = readdirSync(PARTS).filter((f) => !f.endsWith('.cjs'))
ok('meta.parts.1 the parts under scripts/meta were loaded, and nothing else is in there to be passed over', loaded >= 8 && ignored.length === 0, `${loaded} loaded${ignored.length ? `, not a .cjs file: ${ignored.join(' ')}` : ''}`)


const failed = results.filter((r) => !r.pass)
console.log(`${results.length - failed.length}/${results.length} passed`)
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
process.exit(failed.length || broken ? 1 : 0)
