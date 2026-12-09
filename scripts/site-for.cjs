/* M826 (ST6). Pages by use: one short page for each way people arrive, at
   /for/<slug>/, each pointing at the guide page that sets it up and at one
   recipe. A page says what the app does for that person and sends them on;
   the guide stays the one place the steps are written.

   The two links are checked against the RENDERED guide when the site is
   built: the setup page must exist and the recipe must be a heading on
   docs/recipes.html, found by its text. So a recipe renamed or renumbered in
   docs/guide/recipes.md fails the build here instead of leaving a page that
   points at nothing. Hand-written, not generated from Markdown: three pages
   of a few lines each are clearer as data than as a fourth Markdown dialect. */
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('fs')
const { join } = require('path')

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Every claim here is one the guide already makes; the page cites where.
const USES = [
  {
    slug: 'claude-code',
    title: 'Terminal Canvas for Claude Code',
    description: 'Run several Claude Code sessions side by side on one canvas, answer their permission requests in place, and review each one\'s changes before you commit.',
    h1: 'For Claude Code users',
    lede: 'Claude Code is the agent Terminal Canvas knows best. Run several at once, each on its own branch, and see at a glance which one is waiting for you.',
    points: [
      ['Its own branch.', 'Start work opens a chat panel on a new branch and worktree, so two sessions never edit the same checkout.'],
      ['Permission requests on the canvas.', 'Allow or Deny where the request appears. ⌘Y allows the next one, and ⌘J jumps to whichever agent needs you.'],
      ['Tokens and cost.', 'Each panel shows what it has spent, and a budget ceiling can stop it.'],
      ['Review before commit.', 'The review lists the files this chat touched apart from everything else that changed, so you keep or discard each one.'],
    ],
    setup: { page: 'agent-claude-code', label: 'Set up Claude Code', note: 'Install, sign in and check it works.' },
    recipe: '1. From a bug to a pull request',
  },
  {
    slug: 'codex',
    title: 'Terminal Canvas for Codex',
    description: 'Run OpenAI\'s Codex CLI in terminal and chat panels next to your other agents, with each task on its own branch and a review of what it changed.',
    h1: 'For Codex users',
    lede: 'Codex runs in a terminal panel or a chat panel, beside Claude Code or a second Codex, with every task on its own branch.',
    points: [
      ['A terminal or a chat.', 'Run codex in a real terminal, or as a chat that shows turns, tool calls and diffs as a conversation.'],
      ['Its own sandbox.', 'A Codex chat keeps Codex\'s own sandbox policy. The opt-in app server row adds an interrupt and permission requests on the canvas.'],
      ['Picks up where it stopped.', 'A Codex conversation resumes after the app restarts.'],
      ['Two agents, one repository.', 'Each task gets its own branch and worktree, and its review shows only what that agent changed.'],
    ],
    setup: { page: 'agent-codex', label: 'Set up Codex', note: 'Install, sign in and check it works.' },
    recipe: '2. Two agents on one repository',
  },
  {
    slug: 'overnight',
    title: 'Overnight runs with Terminal Canvas',
    description: 'Hand Terminal Canvas a list of tasks before you leave and come back to a morning queue that says which ones failed, need a decision or passed their check.',
    h1: 'For overnight runs',
    lede: 'Give the app a list of tasks, leave the Mac plugged in, and come back to a queue of results to review. Nothing is merged for you.',
    points: [
      ['One at a time, in order.', 'Tasks run one after another. With Claude Code, a usage limit pauses the batch and it resumes when the limit resets.'],
      ['A check per task.', 'Give a task your test command and the morning queue can say checked instead of unchecked.'],
      ['One word each.', 'The morning queue marks every task failed, decide, checked, review or unchecked, with failures first.'],
      ['Awake only when needed.', 'The Mac is kept awake while a batch runs, and only then. A spend ceiling stops a task that costs too much.'],
    ],
    setup: { page: 'overnight', label: 'Start an overnight batch', note: 'Run tonight, what happens while you are away, and the morning queue.' },
    recipe: '4. A list of tasks overnight',
  },
]

function page({ REPO, use, recipeHref, meta }) {
  const points = use.points.map(([b, t]) => `          <li><strong>${esc(b)}</strong> ${esc(t)}</li>`).join('\n')
  const others = USES.filter((u) => u !== use).map((u) => `<a href="../${u.slug}/">${esc(u.h1.replace(/^For /, 'for '))}</a>`).join(' · ')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(use.title)}</title>
    <meta name="description" content="${esc(use.description)}" />
    ${meta.head({ title: use.title, description: use.description, path: `for/${use.slug}/` })}
    <meta name="color-scheme" content="dark light" />
    <!-- No script on this page at all: it is words and links. -->
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'" />
    <link rel="icon" type="image/png" href="../../assets/logo.png" />
    <link rel="stylesheet" href="../../site.css" />
  </head>
  <body>
    <a class="skip" href="#main">Skip to content</a>
    <header class="top">
      <a class="brand" href="../../">
        <img src="../../assets/logo.png" alt="" width="28" height="28" />
        <span>Terminal Canvas</span>
      </a>
      <nav aria-label="Site">
        <a href="../../docs/">Docs</a>
        <a href="../../changelog/">Changelog</a>
        <a href="../../demo/">Live demo</a>
        <a href="${REPO}/releases/latest">Download</a>
        <a href="${REPO}">GitHub</a>
      </nav>
    </header>
    <main id="main" class="use">
      <p class="eyebrow">Terminal Canvas</p>
      <h1>${esc(use.h1)}</h1>
      <p class="lede">${esc(use.lede)}</p>
      <ul class="use__points">
${points}
      </ul>
      <h2>Next</h2>
      <div class="cards">
        <a class="card" href="../../docs/${use.setup.page}.html"><strong>${esc(use.setup.label)}</strong><span>${esc(use.setup.note)}</span></a>
        <a class="card" href="${recipeHref}"><strong>Recipe: ${esc(use.recipe.replace(/^\d+\.\s*/, ''))}</strong><span>One job, start to finish.</span></a>
        <a class="card" href="../../demo/"><strong>Try the live demo</strong><span>In your browser, nothing to install.</span></a>
      </div>
      <p class="use__more">Also: ${others}.</p>
    </main>
    <footer class="foot">
      <span>MIT licensed</span>
      <a href="${REPO}">Source</a>
      <a href="${REPO}/releases">Releases</a>
      <a href="../../changelog/">Changelog</a>
      <a href="${REPO}/issues/new?template=feedback.yml">Feedback</a>
    </footer>
  </body>
</html>
`
}

/** Write out/site/for/<slug>/index.html for each use. Throws when a setup page or recipe is missing. Returns the site paths written. */
function buildForPages({ OUT, REPO }) {
  const meta = require('./site-meta.cjs')
  const recipes = readFileSync(join(OUT, 'docs', 'recipes.html'), 'utf8')
  const paths = []
  for (const use of USES) {
    if (!existsSync(join(OUT, 'docs', `${use.setup.page}.html`))) throw new Error(`for/${use.slug}: docs/${use.setup.page}.html was not built`)
    // A heading is `<h2 id="…">text<a class="anchor"`; find this recipe's id by its text.
    const heading = [...recipes.matchAll(/<h2 id="([^"]+)">([^<]*)<a class="anchor"/g)].find((m) => m[2].trim() === esc(use.recipe))
    if (heading === undefined) throw new Error(`for/${use.slug}: no recipe headed "${use.recipe}" on docs/recipes.html`)
    const dir = join(OUT, 'for', use.slug)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'index.html'), page({ REPO, use, recipeHref: `../../docs/recipes.html#${heading[1]}`, meta }))
    paths.push(`for/${use.slug}/`)
  }
  return paths
}

module.exports = { USES, buildForPages }
