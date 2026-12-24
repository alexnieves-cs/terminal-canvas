'use strict'
/* M1300. A canvas somebody has worked on for a year: tasks in every state,
   the chats that did them, two repositories, a lane, a frame with a name, a
   run, and the things a room has no place for. The fixtures in ../upgrade have
   no tasks at all, and tasks are what a move is about.

   Plain data, so any release can be fed it. `node cut.cjs` in this folder
   has 7.0.0's own code save it, and the file it writes is committed. */
const T = 1_760_000_000_000
const DAY = 86_400_000
const shop = '/Users/me/shop'
const api = '/Users/me/api'
const lane = '/Users/me/Library/Application Support/Terminal Canvas/worktrees/shop-1a2b/refunds'
let x = 0
const P = (id, kind, extra = {}) => ({ id, x: (x += 500), y: 40, w: 480, h: 320, z: x / 500, ...(kind === 'terminal' ? {} : { kind }), ...extra })
const chat = (id, cwd, extra = {}, more = {}) => P(id, 'chat', { chat: { cwd, sessionId: `s-${id}`, ...extra }, ...more })
const task = (id, title, state, day, extra = {}) => ({ id, source: 'typed', title, state, createdAt: T + day * DAY, updatedAt: T + (day + 1) * DAY, ...extra })
const merged = (day, sha) => ({ into: 'main', sha, at: T + day * DAY })

module.exports.yearOfWork = () => ({
  version: 1,
  activeWorkspaceId: 'w1',
  workspaces: [{
    id: 'w1',
    name: 'Fernhill',
    camera: { x: 0, y: 0, scale: 1 },
    selectedId: 'c-pay',
    focusedId: null,
    panels: [
      // A frame with a name, and what is in it.
      chat('c-pay', shop, {}, { title: 'Payments', links: [{ to: 'n-pay' }] }),
      P('t-codex', 'terminal', { cwd: shop, command: 'codex', args: [], agent: 'codex' }),
      P('n-pay', 'note', { note: { form: 'sticky', text: 'Ask about the refund window', tint: 'yellow' } }),
      P('k-pay', 'work', { work: { itemId: 'pay' } }),
      // A teammate with two conversations, one of them in a lane.
      chat('c-ada-old', shop, { teammateId: 'ada' }),
      chat('c-ada', lane, { teammateId: 'ada', dispatch: true }),
      P('r-refunds', 'review', { subject: { subjectId: 'c-ada', repoRoot: shop, baselineSha: 'a'.repeat(40), label: 'refunds', workItemId: 'refunds' } }),
      P('k-refunds', 'work', { work: { itemId: 'refunds' } }),
      // From before a chat said whose it was: only the teammate's list knows.
      chat('c-bo', api),
      // Two terminals that ran together, in no repository of their own.
      P('t-run-a', 'terminal', { cwd: '~', command: '/opt/homebrew/bin/claude', args: [] }),
      P('t-run-b', 'terminal', { cwd: '~', command: 'codex', args: [] }),
      // What a room has no place for.
      P('t-shell', 'terminal', { cwd: shop, command: 'zsh', args: ['-l'] }),
      chat('c-boss', shop, { supervisor: true }),
      P('b-docs', 'browser', { url: 'https://example.com/docs' }),
      P('i-map', 'image', { image: { path: '/Users/me/Pictures/map.png' } }),
      P('w-flow', 'workflow', { workflow: { templateId: 'tpl' } }),
      P('k-gone', 'work', { work: { itemId: 'deleted-last-spring' } }),
      P('k-old', 'work', { work: { itemId: 'old-done' } })
    ],
    groups: [{ id: 'g-pay', label: 'Checkout rewrite', colour: 'blue', panelIds: ['c-pay', 't-codex', 'n-pay', 'k-pay'] }],
    bookmarks: [{ id: 'bm', name: 'The corner with payments', camera: { x: 100, y: 0, scale: 1 } }],
    runs: [{ id: 'run-1', name: 'Search spike', panelIds: ['t-run-a', 't-run-b'], edges: [{ from: 't-run-a', to: 't-run-b' }], startedAt: T, endedAt: T + 5000, entries: [] }],
    annotations: [{ id: 'pin-1', text: 'This one is slow', anchor: { kind: 'panel', panelId: 'c-pay', dx: 10, dy: 10 } }],
    workItems: [
      task('pay', 'Take payments with a saved card', 'working', 1, { panelId: 'c-pay', brief: 'Let a customer pay with a card they saved before.' }),
      task('pay-errors', 'Say why a card was refused', 'todo', 2, { panelId: 'c-pay' }),
      task('refunds', 'Refund part of an order', 'review', 3, { teammateId: 'ada', panelId: 'c-ada', worktreeId: 'wt-1' }),
      task('stock', 'Show what is in stock', 'done', 4, { teammateId: 'ada', panelId: 'c-ada-old', merged: merged(5, 'f00dfeed') }),
      task('limits', 'Limit how often a client may ask', 'todo', 6, { source: 'github', key: 'fernhill/api#41', url: 'https://github.com/fernhill/api/issues/41' }),
      task('keys', 'Rotate the signing keys', 'todo', 7, { teammateId: 'bo' }),
      task('names', 'Pick names for the plans', 'todo', 8),
      task('old-done', 'Write the first readme', 'done', 0)
    ],
    retainedOutcomes: [{ id: 'ro-1', itemId: 'gone', title: 'Move to the new bundler', state: 'done', capturedAt: T, execution: 'completed', sourcePanelId: 'c-gone', refs: { pr: { number: 7, url: 'https://github.com/fernhill/shop/pull/7' } } }]
  }],
  presets: [{ id: 'my-claude', name: 'My Claude', cwd: shop, command: 'claude', args: [], w: 640, h: 400 }],
  defaultPresetId: 'my-claude',
  prompts: [{ id: 'pr-1', name: 'Explain', body: 'Explain this file line by line.' }],
  templates: [{ id: 'tpl', name: 'Two agents', nodes: [{ key: 'a', kind: 'terminal', cwd: shop, command: 'claude', args: [], dx: 0, dy: 0 }], edges: [] }],
  shelf: { columns: [{ id: 'col-1', title: 'Daily', skills: [] }] },
  teammates: [
    { id: 'ada', name: 'Ada', brief: 'Ships small changes', places: [shop], services: [], memory: 'ada', chats: ['c-ada-old', 'c-ada'], messaging: false, scheduling: false },
    { id: 'bo', name: 'Bo', brief: '', places: [api], services: [], memory: 'bo', chats: ['c-bo'], messaging: false, scheduling: false },
    { id: 'cy', name: 'Cy', brief: '', places: [], services: [], memory: 'cy', chats: [], messaging: false, scheduling: false }
  ],
  routines: [{ id: 'rt', name: 'Morning look', teammateId: 'cy', everyMs: DAY, prompt: 'What changed overnight?', paused: true }],
  worktrees: [{ id: 'wt-1', root: shop, path: lane, branch: 'refunds', createdAt: T, panelId: 'c-ada' }],
  baselines: {},
  sessions: {},
  preferences: {},
  recentDirectories: [shop, api],
  recentDirectoryUsed: {}
})
