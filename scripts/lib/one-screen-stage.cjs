/* Builds one-screen-stage.tsx into a page and returns its path. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { mkdirSync, writeFileSync } = require('node:fs')
const ROOT = resolve(__dirname, '..', '..')
const assets = { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' }

module.exports.buildStage = function buildStage() {
  const dir = join(ROOT, 'out', 'verify')
  mkdirSync(dir, { recursive: true })
  buildSync({
    entryPoints: [join(ROOT, 'scripts', 'one-screen-stage.tsx')], outfile: join(dir, 'one-screen-stage.js'),
    bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', loader: assets, define: { 'process.env.NODE_ENV': '"production"' },
    alias: { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
  })
  // The app's own stylesheet too: the window opens over it, and what leaks in is part of what is drawn.
  buildSync({ entryPoints: [join(ROOT, 'src', 'renderer', 'styles.css')], outfile: join(dir, 'one-screen-stage-app.css'), bundle: true, loader: assets })
  const page = join(dir, 'one-screen-stage.html')
  writeFileSync(page, '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="one-screen-stage-app.css"><link rel="stylesheet" href="one-screen-stage.css"></head><body><div id="root"></div><script src="one-screen-stage.js"></script></body></html>')
  return page
}
