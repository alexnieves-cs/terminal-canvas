/**
 * M1212. One finished piece of work, made up, to look at and to test by hand:
 * `npm run dev:web`, then /one-proof/. Not in the published site. The proof is
 * the app's own; what the agents typed and what git has of it are written here.
 *
 *   ?scene=ready|next|hook|accepted|gone|long|format|browser   &theme=light|dark
 */
import shapes from 'virtual:tc-door-shapes'
import cast from '../../../scripts/fixtures/rd-sample/workspace.json'
import { createDemoBridge } from '../fake-bridge'
import type { Cast } from '../demo-layout'
import '@renderer/tokens.css'
import '@renderer/styles.css'
import { useState, type JSX } from 'react'
import { createRoot } from 'react-dom/client'
import { Ground } from '@renderer/eight'
import '@renderer/one/one.css'
import ProofPart from '@renderer/one/proof'
import type { OneEngine, Place } from '@renderer/one/contract'
import { seedChat } from '@renderer/chat/chat-store'
import { makeChatPanel, makePanel } from '@renderer/panels/panels'
import { createRoomsClient } from '@renderer/rooms/rooms-client'
import { makeMove, newRoom, recordHandover, saveRooms, type HandoverEvent, type Room, type RoomAct, type RoomResult } from '@shared/rooms'
import type { ReplayBlob, ReplayCommit, ReplayGitResult } from '@shared/replay'
import type { TranscriptTurn } from '@shared/transcript'
import type { AgentSessionSnapshot } from '@shared/agent-session'

const ask = new URLSearchParams(location.search)
const scene = ask.get('scene') ?? 'ready'
const NAMES = ['Ada', 'Bram', 'Cleo'], LANE = '/work/recipes-export', BASE = 'a'.repeat(40)
const must = <T,>(r: RoomResult<T>): T => { if (!r.ok) throw new Error(r.reason); return r.value }
const change = (n: number): { base: string; content: string } => ({ base: BASE, content: String(n).repeat(32) })
const who = (i: number): { agent: string; panelId: string } => ({ agent: `t:${NAMES[i]!.toLowerCase()}`, panelId: `p${i}` })

let clock = Math.floor((Date.now() - 50 * 60_000) / 1000) * 1000
const tick = (s = 40): number => (clock += s * 1000)

/* ── The files, and everything done to them ── */
const LIST = `import { useState } from 'react'
import { useRecipes } from '../recipes/use-recipes'
import { Button } from '../ui/Button'
import { RecipeCard } from './RecipeCard'

/** Every recipe of a member, newest first. */
export function RecipeList({ memberId }: { memberId: string }) {
  const recipes = useRecipes(memberId)
  const [query, setQuery] = useState('')
  const shown = recipes.filter((r) => r.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <section className="recipes">
      <header>
        <h1>Your recipes</h1>
        <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search" />
      </header>
      <ul>
        {shown.map((r) => <RecipeCard key={r.id} recipe={r} />)}
      </ul>
    </section>
  )
}
`
const CSV = `import type { Recipe } from '../recipes/types'

const HEADINGS = ['Name', 'Serves', 'Minutes', 'Ingredients']

/** One recipe to a row. */
export function toCsv(recipes: Recipe[]): string {
  const rows = recipes.map((r) => [r.name, r.serves, r.minutes, r.ingredients.join(', ')].join(','))
  return [HEADINGS.join(','), ...rows].join('\\n')
}
`
const TEST = `import { expect, test } from 'vitest'
import { toCsv } from './to-csv'

const soup = { id: '1', name: 'Soup, the quick one', serves: 2, minutes: 15, ingredients: ['leek', 'stock'] }

test('a name with a comma stays in one cell', () => {
  expect(toCsv([soup]).split('\\n')[1]).toBe('"Soup, the quick one",2,15,"leek, stock"')
})
`
const files: Record<string, string> = { 'src/list/RecipeList.tsx': LIST, 'README.md': '# Recipes\n\nCook something.\n' }
const first = { ...files }, blobs: Record<string, ReplayBlob> = {}, commits: ReplayCommit[] = [], ids = new Map<string, string>()
const blob = (text: string): string => { let id = ids.get(text); if (id === undefined) { ids.set(text, id = `b${ids.size}`); blobs[id] = { text } } return id }
const turns: TranscriptTurn[][] = [[], [], []]
let uses = 0
const did = (i: number, name: string, input: Record<string, unknown>, out = 'ok', isError = false): void => {
  const id = `u${(uses += 1)}`, at = tick(25)
  turns[i]!.push({ id: `a${id}`, role: 'assistant', at: at - 500, blocks: [{ type: 'tool_use', id, name, input }] } as TranscriptTurn, { id: `r${id}`, role: 'user', at, blocks: [{ type: 'tool_result', toolUseId: id, content: out, isError }] } as TranscriptTurn)
}
const write = (i: number, path: string, content: string): void => { files[path] = content; did(i, 'Write', { file_path: `${LANE}/${path}`, content }) }
const edit = (i: number, path: string, old: string, now: string): void => {
  if (!files[path]!.includes(old)) throw new Error(`no such text in ${path}: ${old}`)
  files[path] = files[path]!.replace(old, () => now)
  did(i, 'Edit', { file_path: `${LANE}/${path}`, old_string: old, new_string: now })
}
const commit = (): void => { commits.push({ sha: `c${commits.length}`, at: tick(5), files: Object.fromEntries(Object.entries(files).map(([p, t]) => [p, blob(t)])) }); clock += 1000 }

/* ── What happened ── */
let rooms: Room[] = [must(newRoom({ id: 'web', name: 'Web app', goal: 'Members can take their recipes with them', at: tick() }))]
let moves = 0
const move = (act: RoomAct): void => { rooms = must(makeMove(rooms, act, { id: `m${(moves += 1)}`, at: tick(1), by: 'you' })) }
const say = (event: Record<string, unknown>): void => { rooms = [must(recordHandover(rooms[0]!, 'w0', { at: tick(2), ...event } as HandoverEvent, []))] }
const ran = (n: number, exitCode: number): Record<string, unknown> => { const at = tick(20); return { key: `k${n}`, panelId: 'check', command: 'npm test', exitCode, startedAt: at - 9000, at, tested: change(n), change: change(n) } }
move({ kind: 'plan', roomId: 'web', work: [{ itemId: 'w0' }, { itemId: 'w1' }] })
NAMES.forEach((_, i) => move({ kind: 'hire', roomId: 'web', agentId: who(i).agent, panelId: `p${i}` }))
say({ kind: 'assigned', ...who(0), by: 'lead' })
write(0, 'src/export/to-csv.ts', CSV)
edit(0, 'src/list/RecipeList.tsx', "import { RecipeCard } from './RecipeCard'\n", "import { toCsv } from '../export/to-csv'\nimport { download } from '../ui/download'\nimport { RecipeCard } from './RecipeCard'\n")
edit(0, 'src/list/RecipeList.tsx', '      </header>\n', "        <Button onClick={() => download('recipes.csv', toCsv(shown))}>Export</Button>\n      </header>\n")
write(0, 'src/export/to-csv.test.ts', TEST)
did(0, 'Bash', { command: 'npm test -- to-csv' }, ' FAIL  src/export/to-csv.test.ts\n  × a name with a comma stays in one cell\n    expected "Soup, the quick one,2,15,leek, stock"\n    to be    "\\"Soup, the quick one\\",2,15,\\"leek, stock\\""\n\n 1 failed', true)
edit(0, 'src/export/to-csv.ts', '/** One recipe to a row. */\n', "const cell = (v: string | number) => (/[\",\\n]/.test(String(v)) ? `\"${String(v).replaceAll('\"', '\"\"')}\"` : String(v))\n\n/** One recipe to a row. */\n")
edit(0, 'src/export/to-csv.ts', "r.ingredients.join(', ')].join(','))", "r.ingredients.join(', ')].map(cell).join(','))")
if (scene === 'long') for (let n = 0; n < 5000; n++) edit(0, 'src/export/to-csv.ts', n === 0 ? '/** One recipe to a row. */' : `/** One recipe to a row, take ${n}. */`, `/** One recipe to a row, take ${n + 1}. */`)
did(0, 'Bash', { command: 'npm test' }, ' ✓ src/export/to-csv.test.ts (1 test)\n\n 14 passed')
files['src/ui/download.ts'] = "/** Written by `npm run gen:ui`. */\nexport function download(name: string, text: string): void {\n  const a = document.createElement('a')\n  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))\n  a.download = name\n  a.click()\n}\n"
commit()
say({ kind: 'built', ...who(0), change: change(1), said: 'Members can export what they see in the list. A name with a comma stays in one cell.' })
say({ kind: 'assigned', ...who(1), by: 'lead' })
/* What it did in its own browser: main's rows, and in the conversation what it got back. */
const browsed: Array<Record<string, unknown>> = []
const browse = (n: number, ask: string, title: string, back: string, picture?: string, refused?: string): void => {
  const use = `b${browsed.length}-${clock}`
  ;(turns[n] ??= []).push({ id: `a${use}`, role: 'assistant', at: tick(1), blocks: [{ type: 'tool_use', id: use, name: 'Bash', input: { command: `tc browser ${ask}` } }] } as TranscriptTurn)
  if (title !== '') browsed.push({ kind: 'event', runId: `browser:p${n}`, panelId: `p${n}`, at: tick(1), event: 'tool', source: 'agent', key: 'browser:web', itemId: 'w0', title, detail: `http://localhost:5173/recipes${refused === undefined ? '' : `\n${refused}`}`, ...(picture === undefined ? {} : { paths: [picture] }) })
  turns[n]!.push({ id: `r${use}`, role: 'user', at: tick(1), blocks: [{ type: 'tool_result', toolUseId: use, content: back, isError: refused !== undefined }] } as TranscriptTurn)
}
const SHOT = (note: string): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" font-family="sans-serif"><rect width="1280" height="800" fill="#fff"/><rect width="1280" height="88" fill="#23533b"/><text x="48" y="56" font-size="30" fill="#fff">Recipes</text><rect x="1060" y="22" width="172" height="46" rx="23" fill="#fff"/><text x="1146" y="53" font-size="22" fill="#23533b" text-anchor="middle">Export</text>${['Leek and potato soup', 'Lemon cake', 'Green curry', 'Plum tart'].map((r, i) => `<rect x="48" y="${128 + i * 130}" width="1184" height="110" rx="14" fill="#eef3ee"/><text x="80" y="${192 + i * 130}" font-size="26" fill="#1c2b22">${r}</text>`).join('')}<rect x="760" y="690" width="472" height="74" rx="12" fill="#1c2b22"/><text x="790" y="736" font-size="24" fill="#fff">${note}</text></svg>`)}`
if (scene === 'browser') {
  browse(1, 'open localhost:5173/recipes', 'Opened localhost:5173', 'Opened localhost:5173', '4 recipes')
  browse(1, 'read', '', 'Recipes\n[e1 button] Export\n[e2 link] Leek and potato soup\n[e3 link] Lemon cake\n[e4 link] Green curry\n[e5 link] Plum tart')
  browse(1, 'click e1', 'Clicked "Export"', 'Clicked "Export"\nIt saved recipes.csv.', 'Saved recipes.csv')
  browse(1, 'click e1', 'Clicked "Export"', 'Clicked "Export"\nIt saved recipes (1).csv.', 'Saved recipes (1).csv')
  browse(1, 'open https://example.com', 'Tried to open', 'tc: example.com is not on this room\'s list, and the person said no\n1 picture was not loaded.', undefined, 'example.com is not on this room\'s list, and the person said no')
  browse(1, 'click e2', 'Clicked "Leek and potato soup"', 'Clicked "Leek and potato soup"', 'gone')
}
did(1, 'Bash', { command: 'node scripts/click-twice.mjs' }, 'two files were saved: recipes.csv, recipes (1).csv')
say({ kind: 'found', ...who(1), change: change(1), findings: ['Two quick clicks save the file twice, and with 4,000 recipes the page stands still for three seconds in between.'], check: ran(1, 1) })
say({ kind: 'assigned', ...who(0), by: 'lead' })
edit(0, 'src/list/RecipeList.tsx', "  const [query, setQuery] = useState('')\n", "  const [query, setQuery] = useState('')\n  const [saving, setSaving] = useState(false)\n")
edit(0, 'src/list/RecipeList.tsx', "        <Button onClick={() => download('recipes.csv', toCsv(shown))}>Export</Button>\n", "        <Button disabled={saving} onClick={() => void save()}>{saving ? 'Exporting…' : 'Export'}</Button>\n")
edit(0, 'src/list/RecipeList.tsx', '\n  return (\n', "\n  async function save() {\n    setSaving(true)\n    try { await download('recipes.csv', toCsv(shown)) } finally { setSaving(false) }\n  }\n\n  return (\n")
did(0, 'Bash', { command: 'npm test' }, ' 15 passed')
commit()
say({ kind: 'fixed', ...who(0), change: change(2), said: 'The button waits until the first file is saved.' })
say({ kind: 'assigned', ...who(1), by: 'lead' })
say({ kind: 'held', ...who(1), change: change(2), checks: [ran(2, 0)], required: ['npm test'], said: 'I clicked it ten times, and tried an empty list and a recipe with quotes in its name.' })
say({ kind: 'assigned', ...who(2), by: 'lead' })
say({ kind: 'read', ...who(2), change: change(2), clean: true, said: 'It does what was asked and nothing else.' })
if (scene === 'next') {
  const now = (event: Record<string, unknown>): void => { rooms = [must(recordHandover(rooms[0]!, 'w1', { at: tick(2), ...event } as HandoverEvent, []))] }
  now({ kind: 'assigned', ...who(0), by: 'lead' })
  now({ kind: 'built', ...who(0), change: change(5), said: 'Soup is found when you type sopu.' })
  now({ kind: 'assigned', ...who(1), by: 'lead' })
  now({ kind: 'held', ...who(1), change: change(5), checks: [ran(5, 0)], required: ['npm test'], said: 'Forty misspelled names all found the right recipe.' })
  now({ kind: 'assigned', ...who(2), by: 'lead' })
  now({ kind: 'read', ...who(2), change: change(5), clean: true, said: 'Short and easy to follow.' })
}
const merged = { into: 'main', sha: 'd'.repeat(40), at: tick() }
if (scene === 'accepted' || scene === 'gone') say({ kind: 'accepted', by: 'you', change: change(2), merged })

/* ── The bridge, with the few answers the proof needs ── */
// A formatter ran on a file after it was typed, and nobody recorded it.
if (scene === 'format') commits[0]!.files['src/export/to-csv.ts'] = blob(`// formatted\n${blobs[commits[0]!.files['src/export/to-csv.ts']!] !== undefined ? (blobs[commits[0]!.files['src/export/to-csv.ts']!] as { text: string }).text : ''}`)
const git: ReplayGitResult = { kind: 'read', base: BASE, tip: 'c1', squashed: false, folders: [LANE], apart: [], files: Object.fromEntries(Object.keys(files).map((p) => [p, p in first ? blob(first[p]!) : null])), commits, blobs }
delete git.files['README.md']
for (const c of commits) delete c.files['README.md']
const seen = Object.keys(git.files).sort().map((path) => ({ path, added: diffOf(path).filter((l) => l.kind === 'add').length, removed: diffOf(path).filter((l) => l.kind === 'del').length, status: ' M' }))
/** From its first line that is not the same to its last: close enough to git's to look at. */
function diffOf(path: string): Array<{ kind: string; text: string }> {
  const text = (b: string | null | undefined): string[] => { const t = b == null ? undefined : blobs[b]; return t !== undefined && 'text' in t ? t.text.replace(/\n$/, '').split('\n') : [] }
  const was = text(git.kind === 'read' ? git.files[path] : null), now = text(commits.map((c) => c.files[path]).filter((b) => b !== undefined).at(-1))
  let a = 0, z = 0
  while (a < Math.min(was.length, now.length) && was[a] === now[a]) a++
  while (z < Math.min(was.length, now.length) - a && was[was.length - 1 - z] === now[now.length - 1 - z]) z++
  const from = Math.max(0, a - 3), to = Math.min(3, z), lines = (s: string, l: string[], kind: string): Array<{ kind: string; text: string }> => l.map((t) => ({ kind, text: s + t }))
  return [...(was.length === 0 ? [{ kind: 'meta', text: 'new file mode 100644' }] : []), { kind: 'meta', text: was.length === 0 ? '--- /dev/null' : `--- a/${path}` }, { kind: 'meta', text: `+++ b/${path}` },
    { kind: 'hunk', text: `@@ -${was.length === 0 ? 0 : from + 1},${was.length - z + to - from} +${from + 1},${now.length - z + to - from} @@` },
    ...lines(' ', was.slice(from, a), 'context'), ...lines('-', was.slice(a, was.length - z), 'del'), ...lines('+', now.slice(a, now.length - z), 'add'), ...lines(' ', was.slice(was.length - z, was.length - z + to), 'context')]
}
window.canvas = createDemoBridge({ cast: cast as Cast, shapes, notice: () => {}, over: {
  lane: { history: async () => (scene === 'gone' ? { kind: 'gone', reason: 'The repository has moved, or it is not open in this workspace.' } : structuredClone(git)), merge: async (req: { dryRun?: boolean }) => req.dryRun === true ? { kind: 'ready', branch: 'export', into: 'main', commits: 2, head: 'c1', root: '/work/recipes', intoHead: BASE }
    : { kind: 'merged', branch: 'export', into: 'main', commits: 2, sha: merged.sha, ...(scene === 'hook' ? { hooked: ['src/ui/generated.ts'] } : {}) } },
  agentSession: { transcript: async (id: string) => ({ turns: scene === 'gone' ? [] : turns[Number(id.slice(1))] ?? [], snapshot: null }), list: async () => [], grants: async () => [] },
  image: { read: async (path: string) => (path === 'gone' ? { kind: 'missing' } : { kind: 'data', dataUrl: SHOT(path), bytes: 1, mediaType: 'image/png' }) },
  review: { identity: async () => change(2), at: async () => ({ kind: 'changes', files: seen, identity: change(2) }), across: async () => ({ kind: 'ready', files: seen }), diff: async (q: { path: string }) => ({ kind: 'diff', lines: diffOf(q.path), truncated: 0 }) },
  ledger: { list: async () => [{ panelId: 'check', command: 'npm test', cwd: LANE, startedAt: clock - 9000, endedAt: clock, exitCode: 0, outputId: 'r1', tested: change(2) }], timeline: async (f: { runId?: string }) => ({ entries: browsed.filter((r) => r['runId'] === f.runId).reverse().map((row) => ({ kind: 'event', row })), reachedStart: true }), output: async () => ({ kind: 'ok', record: { v: 1, runId: 'r1', panelId: 'check', source: 'watcher', command: 'npm test', cwd: LANE, startedAt: clock - 9000, endedAt: clock, exitCode: 0, signal: null, tested: change(2), elided: 0, chars: 400, tail: '', head: `> recipes@1.0.0 test\n> vitest run\n\n${['to-csv', 'download', 'RecipeList', 'search', 'login', 'api'].map((f) => ` ✓ ${f}.test.ts (3 tests)`).join('\n')}\n\n Test Files  6 passed (6)\n      Tests  18 passed (18)\n   Duration  1.94s\n` } }), event: async () => true }
} as never }).bridge

let stored = rooms
const client = createRoomsClient({ list: async () => structuredClone(stored), save: async (_w, save) => { const a = saveRooms(stored, save); if (a.kind === 'saved') stored = a.rooms; return a } }, 'web')
NAMES.forEach((_, i) => seedChat(`p${i}`, { snapshot: { id: `p${i}`, status: 'idle', cwd: LANE, pending: [], queued: 0, costUsd: 0.4 * (i + 1) } as unknown as AgentSessionSnapshot, turns: [] }))
const panels = [makePanel('check', { x: 0, y: 0 }, 9, { cwd: LANE } as never), ...NAMES.map((name, i) => makeChatPanel(`p${i}`, { x: 0, y: 0 }, i, { cwd: LANE, sessionId: `s${i}`, teammateId: name.toLowerCase() }))]
let items: Record<string, unknown>[] = [{ id: 'w0', title: 'Export recipes to a file', brief: 'A member can save the recipes they see as a file their spreadsheet opens.', source: 'typed', state: 'doing', createdAt: 1, updatedAt: 1, ...(scene === 'accepted' || scene === 'gone' ? { state: 'done', merged } : {}) }, { id: 'w1', title: 'Search that forgives typos', source: 'typed', state: 'doing', createdAt: 1, updatedAt: 1 }]
const handoff = { state: 'ready', standing: 'none', changes: { files: seen.length, added: 60, removed: 3, signature: 's', identity: change(2) } }
const none = (): (() => void) => () => {}
let redraw = (): void => {}
const engine = {
  panels, panelsRef: { current: panels }, taskMemberships: () => [{ members: [] }], taskQueue: [], presetRows: [], pendingApprovals: [], get workItems() { return items }, workItemsRef: { get current() { return items } },
  taskContextFor: (id: string) => (id === 'w0' ? { itemId: id, title: String(items[0]!.title), lanePath: LANE, handoff, paths: seen.map((f) => f.path), watchers: [], onRefresh: () => {}, onMarkReviewed: () => {}, onAccepted: () => { items = items.map((i) => (i.id === 'w0' ? { ...i, state: 'done', merged } : i)); redraw() } } : undefined),
  teammates: NAMES.map((name, i) => ({ id: name.toLowerCase(), name, brief: '', skills: [], chats: [`p${i}`], places: ['/work/web'] })), workspaceId: 'web', workspaceName: 'Web', rooms: client,
  registry: { subscribe: none, get: () => undefined, version: () => 0, asking: () => false }
} as unknown as OneEngine

function Page(): JSX.Element {
  const [place, setPlace] = useState<Place>({ level: 'proof', roomId: 'web', itemId: 'w0' } as Place)
  const [, again] = useState(0)
  redraw = () => again((n) => n + 1)
  return (
    <div className="one" data-eight data-level={place.level}>
      <Ground lights={[]} />
      <main className="one__stage">{place.level === 'proof' ? <ProofPart engine={engine} place={place} go={setPlace} shown /> : <button type="button" onClick={() => setPlace({ level: 'proof', roomId: 'web', itemId: 'w0' } as Place)}>{JSON.stringify(place)}</button>}</main>
    </div>
  )
}

document.head.append(Object.assign(document.createElement('style'), { textContent: '.tc-demo-strip, .tc-tour { display: none !important }' }))
document.documentElement.dataset.theme = ask.get('theme') === 'dark' ? 'dark' : 'light'
void client.load().then(() => createRoot(document.getElementById('root')!).render(<Page />))
