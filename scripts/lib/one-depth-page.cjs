/* Builds scripts/one-depth-page.tsx into one folder a window can open as a file. Answers its index.html. */
'use strict'
const { join } = require('node:path')
const { mkdirSync, writeFileSync } = require('node:fs')
const { buildSync } = require('esbuild')
const ROOT = join(__dirname, '../..')
exports.buildDepthPage = () => {
  const out = join(ROOT, 'out/one-depth-page')
  mkdirSync(out, { recursive: true })
  buildSync({
    entryPoints: [join(ROOT, 'scripts/one-depth-page.tsx')], outfile: join(out, 'page.js'), bundle: true, format: 'iife', platform: 'browser', jsx: 'automatic', logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') },
    loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file', '.svg': 'dataurl', '.png': 'dataurl' }
  })
  const page = join(out, 'index.html')
  writeFileSync(page, '<!doctype html><meta charset="utf-8"><title>Depth</title><link rel="stylesheet" href="page.css"><style>html,body{margin:0;height:100%}</style><div id="root"></div><script src="page.js"></script>')
  return page
}
