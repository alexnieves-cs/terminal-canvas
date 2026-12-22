/* M837 (FR6). Help where you are: which guide page answers each top-level
   view, and the guide's pages by title for the palette. Pure, and pinned by
   verify:guide-help against docs/guide itself (every view has a page, every
   anchor is a heading the page has, every page here is a file there with
   this first heading), so a renamed page turns a check red rather than
   sending a person to a 404.

   The address is the published site (build-site.cjs: the overview at docs/,
   every other page at docs/<name>.html). The site builds from main, so it
   is the guide for the released app, which is the app a person has. */

export const GUIDE_BASE = 'https://alexnieves-cs.github.io/terminal-canvas/docs/'

/** Every page of docs/guide, by its first heading. */
export const GUIDE_PAGES: readonly { file: string; title: string }[] = [
  { file: 'README.md', title: 'Terminal Canvas user guide' },
  { file: 'agent-amp.md', title: 'Set up Amp' },
  { file: 'agent-claude-code.md', title: 'Set up Claude Code' },
  { file: 'agent-codex.md', title: 'Set up Codex' },
  { file: 'agent-copilot.md', title: 'Set up GitHub Copilot CLI' },
  { file: 'agent-cursor.md', title: 'Set up Cursor Agent' },
  { file: 'agent-gemini.md', title: 'Set up Gemini CLI' },
  { file: 'agent-kimi.md', title: 'Set up Kimi Code' },
  { file: 'agent-opencode.md', title: 'Set up OpenCode' },
  { file: 'agent-your-own.md', title: 'Use your own command' },
  { file: 'agents.md', title: 'Supported agents' },
  { file: 'coming-from.md', title: 'Coming from tmux or another tool' },
  { file: 'compare.md', title: 'Comparison' },
  { file: 'concepts.md', title: 'Concepts in one picture' },
  { file: 'decisions.md', title: 'Decisions' },
  { file: 'rules.md', title: 'Rules for accepting work' },
  { file: 'faq.md', title: 'FAQ' },
  { file: 'first-task.md', title: 'Your first task' },
  { file: 'full-mode.md', title: 'Extras' },
  { file: 'install.md', title: 'Install' },
  { file: 'keyboard.md', title: 'Keyboard' },
  { file: 'kits-and-wires.md', title: 'Kits, wires and the Command page' },
  { file: 'linux.md', title: 'Linux (preview)' },
  { file: 'mcp.md', title: 'Use Terminal Canvas from another agent' },
  { file: 'overnight.md', title: 'Overnight' },
  { file: 'privacy.md', title: 'Privacy and security' },
  { file: 'recipes.md', title: 'Recipes' },
  { file: 'repo-setup.md', title: 'A repository\'s own setup' },
  { file: 'review.md', title: 'Review' },
  { file: 'team.md', title: 'Run a team from a goal' },
  { file: 'troubleshooting.md', title: 'Troubleshooting' },
  { file: 'uninstall.md', title: 'Uninstall' },
  { file: 'the-back.md', title: 'The back of the window' },
  { file: 'world.md', title: 'The World view' }
]

/**
 * The page for each top-level view (the centre views of the shell, and the
 * World, which sits over the canvas). A view with no page of its own points
 * at the section that explains it.
 */
export const VIEW_GUIDE: Readonly<Record<string, { file: string; anchor?: string }>> = {
  decisions: { file: 'decisions.md' },
  canvas: { file: 'first-task.md' },
  orchestration: { file: 'concepts.md', anchor: 'task' },
  focus: { file: 'concepts.md', anchor: 'task' },
  team: { file: 'concepts.md', anchor: 'workspace' },
  sessions: { file: 'first-task.md', anchor: 'notice-who-needs-you' },
  review: { file: 'review.md' },
  learn: { file: 'review.md', anchor: 'lessons' },
  command: { file: 'kits-and-wires.md' },
  world: { file: 'world.md' }
}

/** The published address of one guide page, at a section when given. */
export function guideUrl(file: string, anchor?: string): string {
  const name = file.replace(/\.md$/, '')
  const page = name === 'README' ? '' : `${name}.html`
  return `${GUIDE_BASE}${page}${anchor === undefined ? '' : `#${anchor}`}`
}

/** The help page for a view; the overview when the view has none. */
export function helpFor(view: string | undefined): { file: string; url: string; title: string } {
  const g = view === undefined ? undefined : VIEW_GUIDE[view]
  const file = g?.file ?? 'README.md'
  const title = GUIDE_PAGES.find((p) => p.file === file)?.title ?? 'the guide'
  return { file, url: guideUrl(file, g?.anchor), title }
}
