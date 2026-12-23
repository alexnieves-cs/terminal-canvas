// M1020. Canvas.tsx as ONE text again, for a check that reads it as text.
//
// The component is split across hooks that were each lifted VERBATIM from one
// contiguous run and are called at exactly the position they left. This reads
// Canvas.tsx and puts each hook's body back in place of its call, so a check that says
// "the canvas does X", or slices from one line to another, reads what it
// always read, in the order it runs.
//
// A hook's text counts only while Canvas still CALLS it: delete the call and
// its body leaves this text, so a check cannot pass on code nothing runs. And a
// lifted file that is NOT put back exactly once throws: a missing body turns a
// "must not contain" check green for no reason.
const { readFileSync, readdirSync, existsSync } = require('node:fs')
const { join } = require('node:path')

const DIR = join(__dirname, '../../src/renderer/canvas')

/** The hook's own body: between its deps destructure and the return that hands
    the results back. */
function bodyOf(name) {
  const file = ['.ts', '.tsx'].map((ext) => join(DIR, name + ext)).find(existsSync)
  if (file === undefined) return null
  const text = readFileSync(file, 'utf8')
  // Only the runs lifted whole. The older splits (M503, M507) keep their own
  // readers in the checks that need them.
  if (!text.includes('(M1020), with one destructured Deps object')) return null
  const head = text.slice(0, text.indexOf(`export interface `))
  const from = text.indexOf('\n  } = deps\n')
  if (from === -1) throw new Error(`canvas-source: ${name} does not destructure deps`)
  const end = text.lastIndexOf('\n}')
  const ret = text.lastIndexOf('\n  return {')
  // The imports go too: a check that asks what the canvas imports means these.
  return { imports: head, body: text.slice(from + '\n  } = deps\n'.length, ret > from ? ret : end) }
}

function canvasSource() {
  const canvas = readFileSync(join(DIR, 'Canvas.tsx'), 'utf8')
  const imports = []
  const put = []
  // A call on one line ends at its own `})`; the lazy form would run on to the next call's.
  const inlined = canvas.replace(/^ {2}(?:const \{[^}]*\} = )?(use[A-Z]\w*)\(\{(?:[^\n]*\}\)$|[\s\S]*?^ {2}\}\)$)/gm, (call, name) => {
    const own = bodyOf(name)
    if (own === null) return call
    imports.push(own.imports)
    put.push(name)
    return own.body
  })
  const lifted = readdirSync(DIR).filter((f) => /^use.*\.tsx?$/.test(f))
    .filter((f) => /Lifted out of Canvas[\s\S]{0,160}\(M1020\)/.test(readFileSync(join(DIR, f), 'utf8'))).map((f) => f.replace(/\.tsx?$/, ''))
  const wrong = lifted.filter((name) => put.filter((p) => p === name).length !== 1)
  if (lifted.length === 0 || wrong.length > 0) throw new Error(`canvas-source: not put back exactly once: ${wrong.join(', ') || 'no lifted hook found'}`)
  return imports.join('\n') + inlined
}

module.exports = { canvasSource }
