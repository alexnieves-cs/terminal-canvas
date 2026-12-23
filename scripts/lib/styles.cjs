/* The renderer's stylesheet as ONE text, for the checks that read it lexically.

   src/renderer/styles.css is an ordered list of `@import './styles/<name>.css'`
   lines (M1010), so a check that opens that file alone reads no rule at all:
   every "nothing here breaks the rule" check would pass, vacuously. Read it
   through readStyles(), which returns the imported files joined in cascade
   order, comments included: the text the one file used to hold.

   Order is part of the contract. Several checks slice from one marker to the
   next, or ask for the first or last match, and mean cascade order by it. */
'use strict'
const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const ROOT = join(__dirname, '..', '..')
const INDEX = 'src/renderer/styles.css'
const readIndex = () => readFileSync(join(ROOT, INDEX), 'utf8')

/** The imported files in cascade order, as repo-relative paths. */
const styleFiles = (index = readIndex()) => {
  const files = [...index.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/@import\s+'\.\/([^']+)';/g)].map((m) => 'src/renderer/' + m[1])
  // Absence reads like compliance in a text check, so an empty list is an error, never ''.
  if (files.length === 0) throw new Error(`${INDEX} imports no style file`)
  return files
}

/** Every imported rule as one text, in cascade order. A missing file throws. */
const readStyles = () => styleFiles().map((f) => readFileSync(join(ROOT, f), 'utf8')).join('')

module.exports = { INDEX, readIndex, readStyles, styleFiles }
