'use strict'
/* M1262. The speech model for the checks, kept in out/speech-model between runs. The sums are the app's own list.
   Hugging Face sometimes answers with a page in place of the file, so it is asked again, and then GitHub is, which has the same files in one archive. */
const { createHash } = require('node:crypto')
const { execFile } = require('node:child_process')
const { mkdirSync, readFileSync, renameSync, rmSync } = require('node:fs')
const { join, resolve } = require('node:path')
const DIR = resolve(__dirname, '../../out/speech-model')
const ARCHIVE = 'sherpa-onnx-moonshine-base-en-quantized-2026-02-27'
const run = (cmd, args) => new Promise((done) => execFile(cmd, args, { timeout: 170000 }, (e) => done(e === null)))
const right = (f, at = join(DIR, f.name)) => { try { const b = readFileSync(at); return b.length === f.bytes && createHash('sha256').update(b).digest('hex') === f.sha256 } catch { return false } }

/** The folder with all of it, or an error that says what did not come. */
async function speechModel({ files, from }) {
  mkdirSync(DIR, { recursive: true })
  await Promise.all(files.filter((f) => !right(f)).map(async (f) => {
    for (let n = 0; n < 2 && !right(f); n++) await run('curl', ['-fsSL', '--max-time', '60', '-o', join(DIR, f.name), `${from}/${f.name}`])
  }))
  if (!files.every((f) => right(f))) {
    const tar = join(DIR, 'all.tar.bz2')
    if (await run('curl', ['-fsSL', '--retry', '3', '--max-time', '160', '-o', tar, `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${ARCHIVE}.tar.bz2`]) && await run('tar', ['-xjf', tar, '-C', DIR])) for (const f of files) renameSync(join(DIR, ARCHIVE, f.name), join(DIR, f.name))
    rmSync(tar, { force: true }); rmSync(join(DIR, ARCHIVE), { recursive: true, force: true })
  }
  const bad = files.filter((f) => !right(f)).map((f) => f.name)
  if (bad.length > 0) throw new Error(`the speech model did not come: ${bad.join(', ')}`)
  return DIR
}
module.exports = { speechModel }
