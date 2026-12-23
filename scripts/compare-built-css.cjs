/* Are two built stylesheets the same rules in the same order? (M1010)

     node scripts/compare-built-css.cjs <before.css|dir> <after.css|dir>

   For a change that only moves CSS between files: build before, copy
   out/renderer/assets aside, build after, compare. Both sides are PARSED and
   every rule, at-rule and declaration is listed with the at-rules around it,
   so only comments and runs of whitespace are
   ignored (inside a quoted string too). Order counts, because it is the
   cascade. Exits 1 on the first difference. postcss is the parser Vite brings. */
'use strict'
const { readFileSync, readdirSync, statSync } = require('node:fs')
const { join } = require('node:path')
const postcss = require('postcss')

const listing = (css) => {
  const out = []
  const squash = (s) => String(s ?? '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ').trim()
  const walk = (node, inside) => node.each((n) => {
    if (n.type === 'comment') return
    if (n.type === 'decl') { out.push(`${inside} | ${n.prop}: ${squash(n.value)}${n.important ? ' !important' : ''}`); return }
    const head = n.type === 'rule' ? squash(n.selector) : `@${n.name} ${squash(n.params)}`
    out.push(`${inside} > ${head}`)
    if (n.nodes) walk(n, `${inside} > ${head}`)
  })
  walk(postcss.parse(css), '')
  return out
}

// A built file is `<chunk>-<hash>.css`: pair by chunk, since the hash is the content's.
const load = (path) => {
  if (!statSync(path).isDirectory()) return new Map([['file', readFileSync(path, 'utf8')]])
  const chunks = new Map()
  for (const f of readdirSync(path).filter((n) => n.endsWith('.css')).sort()) {
    const chunk = f.replace(/-[\w-]{8}\.css$/, '')
    if (chunks.has(chunk)) { console.error(`${path} holds two ${chunk} files: compare them one by one`); process.exit(2) }
    chunks.set(chunk, readFileSync(join(path, f), 'utf8'))
  }
  return chunks
}

const [before, after] = process.argv.slice(2)
if (!before || !after) { console.error('usage: compare-built-css.cjs <before> <after>'); process.exit(2) }
const a = load(before)
const b = load(after)
let bad = a.size === 0 || [...a.keys()].join() !== [...b.keys()].join()
if (bad) console.log(`chunks differ: [${[...a.keys()]}] and [${[...b.keys()]}]`)
for (const [chunk, css] of a) {
  if (!b.has(chunk)) continue
  const x = listing(css)
  const y = listing(b.get(chunk))
  const at = Array.from({ length: Math.max(x.length, y.length) }).findIndex((_, i) => x[i] !== y[i])
  if (at < 0) { console.log(`same  ${chunk}: ${x.length} rules and declarations, in order`); continue }
  bad = true
  console.log(`DIFFERS ${chunk} at ${at + 1}\n  before ${x[at]}\n  after  ${y[at]}`)
}
process.exitCode = bad ? 1 : 0
