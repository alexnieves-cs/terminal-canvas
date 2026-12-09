'use strict'
/* M861 (RL2). The layout a person has after months of use: two workspaces,
   every panel kind, groups, bookmarks, links, and every top-level record
   (presets, prompts, templates, teammates, routines, the shelf, review
   baselines, sessions, worktrees, recent folders). It is fed to each
   release's own parser and serialiser by scripts/upgrade-fixtures.cjs, so
   anything a release did not know is dropped by that release, not by us.

   Kept plain data on purpose: no import from src/, so it means the same
   thing to every release it is fed to. */

const P = (id, x, kind, extra = {}) => ({ id, x, y: 40, w: 480, h: 320, z: x / 10 + 1, title: `${kind} ${id}`, ...(kind === 'terminal' ? {} : { kind }), ...extra })

const panels = [
  // A pre-M9b terminal: no `kind` key at all.
  P('p-term', 0, 'terminal', { cwd: '/Users/me/app', command: 'zsh', args: ['-l'], fontSize: 14, locked: true, pinned: true, links: [{ to: 'p-agent' }] }),
  P('p-agent', 500, 'terminal', { kind: 'terminal', cwd: '/Users/me/app', command: 'claude', args: [], agent: 'claude-code', agentOptions: { permissionMode: 'plan', model: 'opus' }, worktree: true, env: { FOO: 'bar' } }),
  P('p-codex', 1000, 'terminal', { kind: 'terminal', cwd: '/Users/me/app', command: 'codex', args: [], agent: 'codex' }),
  P('p-review', 1500, 'review', { subject: { subjectId: 'p-agent', repoRoot: '/Users/me/app', baselineSha: 'a'.repeat(40), label: 'claude' } }),
  P('p-file', 2000, 'file', { source: { path: '/Users/me/app/README.md' } }),
  P('p-github', 2500, 'github'),
  P('p-toolbox', 3000, 'toolbox', { source: { cwd: '/Users/me/app', label: 'app' } }),
  P('p-memory', 3500, 'memory', { source: { root: '/Users/me/app' } }),
  P('p-watcher', 4000, 'watcher', { watch: { cwd: '/Users/me/app', command: 'npm', args: ['test'], trigger: { kind: 'path', path: '/Users/me/app/src' } } }),
  P('p-chat', 4500, 'chat', { chat: { cwd: '/Users/me/app', sessionId: 'chat-session-1', agent: 'claude-code' } }),
  P('p-browser', 5000, 'browser', { url: 'http://localhost:5173/' }),
  P('p-work', 5500, 'work', { work: { itemId: 'item-1' } }),
  P('p-skill', 6000, 'skill', { skill: { scope: 'user', name: 'review-pr' } }),
  P('p-workflow', 6500, 'workflow', { workflow: { templateId: 'tpl-1' } }),
  P('p-image', 7000, 'image', { image: { path: '/Users/me/Pictures/diagram.png' } }),
  P('p-shape', 7500, 'shape', { shape: { form: 'decision', text: 'Ship it?' } }),
  P('p-sticky', 8000, 'note', { note: { form: 'sticky', text: 'Remember the migration', tint: 'yellow' } }),
  P('p-frame', 8500, 'note', { note: { form: 'frame', text: 'Area' } }),
  P('p-kit', 9000, 'kit', { kitName: 'pomodoro' }),
  P('p-agents', 9500, 'agents')
]

const camera = { x: -120, y: 60, scale: 0.75 }

const richLayout = (preferences) => ({
  version: 1,
  activeWorkspaceId: 'ws-2',
  workspaces: [
    {
      id: 'default',
      name: 'Main',
      panels,
      groups: [{ id: 'g-1', label: 'Agents', colour: 'violet', panelIds: ['p-agent', 'p-codex'] }],
      camera,
      selectedId: 'p-agent',
      focusedId: 'p-term',
      bookmarks: [{ id: 'b-1', name: 'Review corner', camera: { x: 1400, y: 0, scale: 1 } }],
      runs: []
    },
    {
      id: 'ws-2',
      name: 'Side project',
      panels: [P('q-term', 0, 'terminal', { cwd: '/Users/me/side', command: 'zsh', args: [] })],
      groups: [],
      camera: { x: 0, y: 0, scale: 1 },
      selectedId: null,
      focusedId: null,
      bookmarks: [],
      runs: []
    }
  ],
  presets: [{ id: 'my-claude', name: 'My Claude', cwd: '/Users/me/app', command: 'claude', args: ['--verbose'], w: 640, h: 400, agent: 'claude-code', agentOptions: { model: 'sonnet' }, worktree: true, env: { A: '1' } }],
  defaultPresetId: 'my-claude',
  prompts: [{ id: 'pr-1', name: 'Explain', body: 'Explain this file line by line.' }],
  templates: [{
    id: 'tpl-1', name: 'Review a repo', description: 'Two agents and a handoff',
    nodes: [
      { key: 'a', kind: 'terminal', cwd: '/Users/me/app', command: 'claude', args: [], title: 'Writer', message: 'Write the change', dx: 0, dy: 0 },
      { key: 'b', kind: 'terminal', cwd: '/Users/me/app', command: 'codex', args: [], title: 'Reviewer', dx: 520, dy: 0 }
    ],
    edges: [{ from: 'a', to: 'b', trigger: 'exit-ok' }]
  }],
  shelf: { columns: [{ id: 'col-1', title: 'Daily', skills: [{ scope: 'user', name: 'review-pr' }] }] },
  teammates: [{ id: 'tm-1', name: 'Reviewer', brief: 'Reviews every PR', places: ['/Users/me/app'], services: [], chats: [], skills: ['review-pr'] }],
  routines: [{ id: 'rt-1', name: 'Morning review', teammateId: 'tm-1', everyMs: 86_400_000, prompt: 'Review what changed overnight', paused: true }],
  preferences,
  baselines: { 'p-agent': { root: '/Users/me/app', sha: 'b'.repeat(40) } },
  sessions: { 'p-agent': '11111111-2222-4333-8444-555555555555' },
  worktrees: [{ id: 'wt-1', root: '/Users/me/app', path: '/Users/me/app-wt/p-agent', branch: 'tc/p-agent', createdAt: 1_765_000_000_000, panelId: 'p-agent' }],
  recentDirectories: ['/Users/me/app', '/Users/me/side'],
  recentDirectoryUsed: { '/Users/me/app': 1_765_000_000_000 }
})

/* A value a person could have chosen that is NOT the default, so it has to be
   written and has to come back. undefined = no safe non-default (left out). */
const changedValue = (def) => {
  if (def.type === 'boolean') return !def.default
  if (def.type === 'number') {
    const step = Number.isInteger(def.default) ? 1 : 0.1
    const up = def.default + step
    if (def.max === undefined || up <= def.max) return up
    const down = def.default - step
    return def.min === undefined || down >= def.min ? down : undefined
  }
  if (def.type === 'enum') return (def.values || []).find((v) => v !== def.default)
  if (def.type === 'list') return ['upgrade-fixture']
  if (def.type === 'text') return def.default === 'upgrade-fixture' ? 'upgrade-fixture-2' : 'upgrade-fixture'
  return undefined
}

module.exports = { richLayout, changedValue }
