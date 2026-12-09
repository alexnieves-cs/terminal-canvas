/* `node scripts/upgrade-fixtures.cjs` (M861, RL2): CUTS the upgrade fixtures
   from the release tags. Run by hand when a release is tagged; the files it
   writes are committed, and `verify:upgrade` reads them with no git history
   (CI clones shallow, and tags are not fetched there).

   For each tag it takes THAT release's own src/shared (git archive), bundles
   its parseLayout, serialiseLayout and SETTINGS, and asks it to save a rich
   layout: every panel kind and every top-level record a person builds up,
   plus a changed value for every setting that release had. What the old
   parser drops (a kind it never knew) is dropped by the old code itself, so
   each fixture is what that release really wrote to layout.json, not a guess
   at it. The current build then has to load it with nothing lost.

   `--tags v6.0.0,v6.3.0` limits the run; the default is every v6.* tag. */
'use strict'
const { buildSync } = require('esbuild')
const { execFileSync } = require('node:child_process')
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { richLayout, changedValue } = require('./fixtures/upgrade/rich-layout.cjs')

const ROOT = join(__dirname, '..')
const OUT = join(ROOT, 'scripts', 'fixtures', 'upgrade')

const tagArg = (process.argv.find((a) => a.startsWith('--tags=')) || '').slice(7)
const tags = tagArg ? tagArg.split(',') : execFileSync('git', ['tag', '-l', 'v6.*', '--sort=v:refname'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean)
if (!tags.length) { console.error('no v6.* tags here: git fetch --tags first'); process.exit(1) }

for (const tag of tags) {
  const dir = mkdtempSync(join(tmpdir(), `tc-upgrade-${tag}-`))
  try {
    const tar = execFileSync('git', ['archive', tag, 'src/shared'], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 })
    execFileSync('tar', ['-x', '-C', dir], { input: tar })
    const bundle = join(dir, 'bundle.cjs')
    buildSync({
      stdin: {
        contents: "module.exports = { ...require('./src/shared/layout-schema.ts'), SETTINGS: require('./src/shared/settings-schema.ts').SETTINGS }",
        resolveDir: dir,
        loader: 'js'
      },
      outfile: bundle,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      // Third-party imports resolve from this checkout's node_modules.
      nodePaths: [join(ROOT, 'node_modules')],
      alias: { '@shared': join(dir, 'src', 'shared') },
      logLevel: 'silent'
    })
    const old = require(bundle)
    const preferences = {}
    for (const def of old.SETTINGS) {
      const v = changedValue(def)
      if (v !== undefined) preferences[def.id] = v
    }
    const parsed = old.parseLayout(JSON.stringify(richLayout(preferences)))
    // Exactly what layout-store.ts's writeNow does with a snapshot.
    const { settings: _legacy, ...onDisk } = parsed.snapshot
    const written = old.serialiseLayout(onDisk)
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `${tag}.layout.json`), written + '\n')
    const kinds = new Set(parsed.snapshot.workspaces.flatMap((w) => w.panels.map((p) => p.kind || 'terminal')))
    console.log(`${tag}: layout v${old.LAYOUT_VERSION}, ${parsed.snapshot.workspaces.reduce((n, w) => n + w.panels.length, 0)} panels (${[...kinds].sort().join(', ')}), ${Object.keys(parsed.snapshot.preferences).length} settings changed${parsed.warnings.length ? `; it dropped: ${parsed.warnings.join(' | ')}` : ''}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
