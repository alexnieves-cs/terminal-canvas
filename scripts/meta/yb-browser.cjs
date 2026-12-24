/* verify:meta, part: an agent's own browser (M1200).
   Loaded by scripts/verify-meta.cjs; run it with npm run verify:meta. */
'use strict'
const { readdirSync, readFileSync } = require('node:fs')
const { join } = require('node:path')

module.exports = ({ ok, read, stripComments, ROOT }) => {
  const files = readdirSync(join(ROOT, 'src'), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f))
  const driving = files.filter((f) => /\bdebugger\b\s*\.\s*attach\(/.test(stripComments(readFileSync(join(ROOT, 'src', f), 'utf8')))).map((f) => f.replaceAll('\\', '/'))
  const engine = stripComments(read('src/main/browser-engine.ts') ?? '')
  // yb-browser.1. The debugger can type and click as the person. It is attached in one file, to a page that file made
  // itself; a way to pass in a window or an id would be a way to drive the app.
  ok('yb-browser.1 the debugger is attached in src/main/browser-engine.ts only, once, to a page made there, and that file has no way to look up another page',
    JSON.stringify(driving) === '["main/browser-engine.ts"]' && (engine.match(/\.attach\(/g) ?? []).length === 1 && /const window = new this\.deps\.BrowserWindow\(/.test(engine) && /const page = window\.webContents/.test(engine) && /page\.debugger\.attach\(/.test(engine) &&
      !/fromId|getAllWebContents|getFocusedWebContents|getAllWindows|getFocusedWindow|fromDevToolsTargetId|mainWindow/.test(engine), JSON.stringify(driving))
  // yb-browser.2. `persist:` in front of a session's name writes it to the disk, and leaving the name out shares the
  // app's own. Both look the same on the screen.
  ok('yb-browser.2 its session has a new random name and is never written to the disk, and it has no preload',
    (engine.match(/sessionOf\(/g) ?? []).length === 1 && /sessionOf\(`tc-agent-\$\{randomBytes\(12\)/.test(engine) && !/persist:|preload|partition:(?!\s*string\b)/.test(engine) && /'<-loopback>'/.test(engine))
}
