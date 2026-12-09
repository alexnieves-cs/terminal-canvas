/* M825 (ST1). The two facts on the landing page that would go stale if they
   were typed into site/index.html, filled in when the site is built:

   - `<!-- tc:works-with -->`: the agent names, from AGENT_SUPPORT in
     src/shared/agent-support.ts (AG1), the same rows the guide's table and
     the app's first-run card are drawn from. Names as text, never logos: a
     logo is a trademark used as decoration, and a name says the same thing.
   - `<!-- tc:version -->`: package.json's version.

   A marker missing from the page fails the build: a strip that silently
   stopped being filled in would be the stale copy this exists to prevent. */
const { mkdirSync, readFileSync, writeFileSync } = require('fs')
const { dirname, join } = require('path')

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The agent names, bundled from the app's own table the way build-site bundles the Markdown grammar. */
function agentNames(ROOT) {
  const { buildSync } = require('esbuild')
  const out = join(ROOT, 'out', 'verify', 'site-agent-support.cjs')
  mkdirSync(dirname(out), { recursive: true })
  buildSync({ entryPoints: [join(ROOT, 'src', 'shared', 'agent-support.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error' })
  delete require.cache[out]
  return require(out).supportedAgentNames()
}

function worksWith(names) {
  return `<ul class="works__list">
          ${names.map((n) => `<li>${esc(n)}</li>`).join('\n          ')}
          <li class="works__shell">any shell</li>
        </ul>`
}

/** Fill the markers in out/site/index.html. Throws when one is missing. */
function fillLanding({ ROOT, OUT }) {
  const file = join(OUT, 'index.html')
  let html = readFileSync(file, 'utf8')
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
  const names = agentNames(ROOT)
  for (const marker of ['<!-- tc:works-with -->', '<!-- tc:version -->']) {
    if (!html.includes(marker)) throw new Error(`site/index.html has lost its ${marker} marker`)
  }
  html = html.replace('<!-- tc:works-with -->', worksWith(names)).replace('<!-- tc:version -->', `v${esc(version)}`)
  writeFileSync(file, html)
  return names
}

module.exports = { fillLanding, agentNames }
