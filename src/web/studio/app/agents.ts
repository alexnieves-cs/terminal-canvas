/**
 * Stage 1 prototype (M704). Ten scripted agent sessions for the Command deck.
 *
 * Each one is a byte stream, the way a real PTY would deliver it, and the
 * deck learns its state only through the universal-state rules in
 * agent-signal.ts: OSC 9 (Codex), OSC 9;4 progress, OSC 777 (Aider, which
 * the canvas has no adapter for), OSC 133 prompt marks (a shell), and hook
 * events sent as `tc agent signal` lines (Claude Code). Nothing here sets a
 * state directly; the scripts only print, and the rules decide.
 *
 * What an adapter would know beyond the bytes (the y/n choices of a known
 * prompt, a diff's size once it stops) rides along as plain metadata.
 */
import { FRESH, foldChunk, foldSignal, hookSignal, START, type AgentLive, type ScanPos } from '@shared/studio/agent-signal'
import { parseStudioLine } from '@shared/studio/tc-studio'
import type { DeckAgent } from '@shared/studio/command-lanes'
import { studio } from './model'

interface Step { t: number; out?: string; hook?: [string, string?]; set?: Partial<DeckAgent> }
interface Script { meta: Omit<DeckAgent, 'state' | 'since' | 'ask' | 'source'>; choices?: string[]; primary?: number; steps: Step[]; after?: Record<string, Step[]> }

const ESC = '\x1b'
const BEL = '\x07'
const osc9 = (s: string): string => `${ESC}]9;${s}${BEL}`
const prog = (pct: number): string => `${ESC}]9;4;1;${pct}${BEL}`
const notify = (title: string, body: string): string => `${ESC}]777;notify;${title};${body}${ESC}\\`
const prompt = `${ESC}]133;A${BEL}`
const cmd = `${ESC}]133;C${BEL}`

const SCRIPTS: Script[] = [
  {
    meta: { id: 'a-labels', agent: 'codex', task: 'Flight labels', folder: 'frontier-fly/mission' },
    choices: ['Deny', 'Allow'],
    steps: [
      { t: -620, out: '> Label flight 0412 with the Vision boxes\n\n' },
      { t: -600, out: 'Read  labels/labels.json  198 boxes\nRead  wire Vision.boxes  212 boxes\nWrite labels/labels.tmp.json\n  + 212 boxes, 14 new roofs, 3 pools moved\n\n' },
      { t: -190, out: 'Merged the Vision boxes with your labels. 41 of your hand\nfixes from Nov 26 differ from what Vision found; the merge\nkeeps Vision\'s version.\n\n' },
      { t: -180, out: osc9('Overwrite labels/labels.json?') }
    ],
    after: {
      Allow: [{ t: 1, out: 'Write labels/labels.json  212 boxes\n' }, { t: 3, out: `Done. labels.json now holds Vision's boxes.\n${ESC}]9;4;0${BEL}`, set: { review: { checks: 'green', files: 1, plus: 212, minus: 41 } } }],
      Deny: [{ t: 1, out: 'Kept labels/labels.json as it is. The merge stays in labels.tmp.json.\n' }, { t: 2, out: `${ESC}]9;4;0${BEL}`, set: { review: { checks: 'green', files: 1, plus: 212, minus: 0 } } }]
    }
  },
  {
    meta: { id: 'a-film', agent: 'claude', task: 'Night film export', folder: 'terminal-canvas/scripts' },
    choices: ['Deny', 'Allow'],
    steps: [
      { t: -900, hook: ['SessionStart'] },
      { t: -880, hook: ['UserPromptSubmit'], out: '> Export tonight\'s film of the canvas and check it\n\n' },
      { t: -700, hook: ['PreToolUse'], out: 'Read   scripts/film-sample.cjs\nRun    node scripts/film-sample.cjs --night\n  wrote out/film/night-1128.mp4 (2:14)\n\n' },
      { t: -77, out: 'The film is written. verify:visual compares its frames with\nthe goldens; it opens a window for about a minute.\n\n' },
      { t: -75, hook: ['Notification', 'Run verify:visual?'] }
    ],
    after: {
      Allow: [{ t: 1, hook: ['PreToolUse'], out: 'Run    npm run verify:visual\n' }, { t: 7, out: '  12 of 12 frames match\n' }, { t: 8, hook: ['Stop'], set: { review: { checks: 'green', files: 1, plus: 0, minus: 0 } } }],
      Deny: [{ t: 1, hook: ['Stop'], out: 'Left verify:visual for you to run.\n', set: { review: { checks: 'running', files: 1, plus: 0, minus: 0 } } }]
    }
  },
  {
    meta: { id: 'a-aider', agent: 'aider', task: 'Route planner tests', folder: 'drift-school/sim' },
    steps: [
      { t: -480, out: `${cmd}aider --test\n` },
      { t: -470, out: 'Added sim/planner.py to the chat.\nAdded tests/test_planner.py to the chat.\nRunning pytest -q tests/test_planner.py\n  ....F.\n' },
      { t: 22, out: 'One test assumes a 32 m grid, the planner uses 50 m.\n\n' },
      { t: 24, out: notify('aider', 'Which grid size should the planner use?') }
    ],
    after: { '*': [{ t: 1, out: 'Using that grid for the planner and the test.\nRunning pytest -q tests/test_planner.py\n' }, { t: 6, out: `  ......\n6 passed\n${prompt}`, set: { review: { checks: 'green', files: 2, plus: 9, minus: 4 } } }] }
  },
  {
    meta: { id: 'a-shader', agent: 'claude', task: 'Shader pass', folder: 'terminal-canvas/renderer/canvas', doing: 'Warming the edge glow toward the east' },
    choices: ['Deny', 'Allow'],
    steps: [
      { t: -380, hook: ['SessionStart'] },
      { t: -370, hook: ['UserPromptSubmit'], out: '> Warm the glow toward the east; pulse it with the roof count\n\n' },
      { t: -360, hook: ['PreToolUse'], out: 'Read  shaders/edges.frag\nEdit  shaders/edges.frag\n  + uniform float uCount;\n  + vec3 tint = mix(cool, amber, uv.x);\n  + glow *= 1.0 + 0.004 * uCount;\n' },
      { t: 50, out: 'edges.frag reloaded with no errors. To pulse with the roofs\nit needs Vision\'s count wired into uCount.\n\n' },
      { t: 52, hook: ['Notification', 'Wire Vision count into uCount?'] }
    ],
    after: {
      Allow: [{ t: 1, hook: ['PreToolUse'], out: 'Wire  Vision count to edges.frag uCount\n' }, { t: 4, hook: ['Stop'], out: 'The glow now rises with the roof count; undo the wire with ⌘Z.\n', set: { doing: undefined, review: { checks: 'green', files: 1, plus: 3, minus: 1 } } }],
      Deny: [{ t: 1, hook: ['Stop'], out: 'Left the wire for you.\n', set: { doing: undefined, review: { checks: 'green', files: 1, plus: 3, minus: 1 } } }]
    }
  },
  {
    meta: { id: 'a-wires', agent: 'claude', task: 'Wires prototype', folder: 'terminal-canvas/renderer' },
    steps: [{ t: -3000, hook: ['SessionStart'] }, { t: -2990, hook: ['UserPromptSubmit'], out: '> Prototype wires in the web demo\n' }, { t: -1320, hook: ['Stop'], out: 'verify:wires 14 of 14 passed\n', set: { review: { checks: 'green', files: 6, plus: 412, minus: 38 } } }]
  },
  {
    meta: { id: 'a-roofs', agent: 'codex', task: 'Roof counts to CSV', folder: 'frontier-fly/viz' },
    steps: [{ t: -2400, out: '> Export the roof counts per frame\n' }, { t: -2300, out: prog(60) }, { t: -1860, out: `Wrote viz/roof_counts.csv\n${ESC}]9;4;0${BEL}`, set: { review: { checks: 'green', files: 2, plus: 84, minus: 3 } } }]
  },
  {
    meta: { id: 'a-router', agent: 'claude', label: 'Claude ×3', task: 'Wire router', folder: 'terminal-canvas/shared', doing: '3 tries in parallel, one failed its check', tries: ['running', 'running', 'red'] },
    steps: [{ t: -740, hook: ['SessionStart'] }, { t: -720, hook: ['UserPromptSubmit'], out: '> Route wires around panels, three ways\n' }, { t: -700, hook: ['PreToolUse'], out: 'try-1  dev server up, check running\ntry-2  dev server up, check running\ntry-3  check failed: wire order test\n' }]
  },
  {
    meta: { id: 'a-render', agent: 'codex', task: 'Cloud render queue', folder: 'propwash-fpv/render', doing: 'Running the render tests' },
    steps: [{ t: -840, out: '> Queue the render jobs and test them\n' }, { t: -830, out: prog(31) }, { t: -10, out: 'render tests, 31 of 48\n' }]
  },
  {
    meta: { id: 'a-clip', agent: 'shell', task: 'Clip trims', folder: '~/footage', doing: 'ffmpeg trimming 14 clips' },
    steps: [{ t: -130, out: `${prompt}$ ` }, { t: -120, out: `${cmd}for f in raw/*.mp4; do ffmpeg -ss 3 -i "$f" -c copy "trim/$f"; done\n` }, { t: 40, out: `14 clips trimmed\n${prompt}$ ` }]
  },
  { meta: { id: 'q-docs', agent: 'claude', task: 'Vision kit docs', folder: 'terminal-canvas/scripts', after: 'Wires prototype merges' }, steps: [] },
  { meta: { id: 'q-replay', agent: 'codex', task: 'Replay export', folder: 'frontier-fly/ui', after: 'Night film export' }, steps: [] }
]

interface Run { s: Script; live: AgentLive; pos: ScanPos; screen: string; meta: Omit<DeckAgent, 'state' | 'since' | 'ask' | 'source'>; askedAt?: number }
const runs = new Map<string, Run>()
export const answered: Array<{ id: string; ms: number }> = []

const CLEAN = new RegExp(`${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)|${ESC}\\[[0-9;?]*[A-Za-z]`, 'g')

function apply(r: Run, step: Step, now: number): void {
  if (step.set) r.meta = { ...r.meta, ...step.set }
  // Printed text first, then the hook: a Stop that comes with its last words still ends idle.
  if (step.out) {
    const f = foldChunk(r.live, r.pos, step.out, now)
    r.live = f.live
    r.pos = f.pos
    r.screen = (r.screen + step.out.replace(CLEAN, '')).split('\n').slice(-40).join('\n')
  }
  if (step.hook) {
    const [event, message] = step.hook
    const line = `tc agent signal --panel ${r.s.meta.id} --event ${event}${message ? ` --message "${message.replace(/"/g, "'")}"` : ''}`
    const p = parseStudioLine(line)
    if (p.ok && p.req.verb === 'agent.signal') { const sig = hookSignal(p.req.event, p.req.message); if (sig) r.live = foldSignal(r.live, sig, now) }
  }
  if (r.live.state === 'wants-you' && r.askedAt === undefined) r.askedAt = now
}

function deckOf(r: Run): DeckAgent {
  const ask = r.live.state === 'wants-you' ? { text: r.live.ask ?? 'Waiting for you', choices: r.s.choices ?? [], ...(r.s.primary !== undefined ? { primary: r.s.primary } : {}) } : undefined
  return { ...r.meta, state: r.live.state, since: r.live.since, ...(ask ? { ask } : {}), ...(r.live.source ? { source: r.live.source } : {}) }
}

function publish(): void {
  const agents = [...runs.values()].map(deckOf)
  const screens = Object.fromEntries([...runs.values()].map((r) => [r.s.meta.id, r.screen]))
  studio.set((s) => ({ ...s, agents, screens, focus: s.focus ?? agents.find((a) => a.state === 'wants-you')?.id ?? null }))
}

function schedule(r: Run, steps: Step[], from: number): void {
  for (const st of steps) {
    if (st.t <= 0) continue
    setTimeout(() => { apply(r, st, Date.now()); publish() }, Math.max(0, from + st.t * 1000 - Date.now()))
  }
}

/** Answer an ask: what you type reaches the agent as input, and its script goes on. */
export function answer(id: string, choice: string): void {
  const r = runs.get(id)
  if (!r || r.live.state !== 'wants-you') return
  const now = Date.now()
  if (r.askedAt !== undefined) answered.push({ id, ms: now - r.askedAt })
  r.askedAt = undefined
  r.live = foldSignal(r.live, { source: 'input', state: 'busy' }, now)
  r.screen += `\n${choice}\n`
  const next = r.s.after?.[choice] ?? r.s.after?.['*'] ?? []
  schedule(r, next, now)
  publish()
}

/** Run every script from the same clock. Steps before 0 happened before the page opened. */
export function startAgents(): void {
  if (runs.size) return
  const load = Date.now()
  for (const s of SCRIPTS) {
    const r: Run = { s, live: FRESH(load - 3_600_000), pos: START, screen: '', meta: s.meta }
    for (const st of s.steps) if (st.t <= 0) apply(r, st, load + st.t * 1000)
    if (s.meta.after) r.live = { state: 'starting', since: load - 600_000 }
    runs.set(s.meta.id, r)
    schedule(r, s.steps, load)
  }
  publish()
  setInterval(publish, 20_000) // ages move on
}

/** `tc agent signal` from the console reaches the same rules. */
export function signal(id: string, event: string, message?: string): string {
  const r = runs.get(id)
  if (!r) return `no agent ${id}`
  const sig = hookSignal(event, message)
  if (!sig) return `${event} is not a hook event`
  r.live = foldSignal(r.live, sig, Date.now())
  if (r.live.state === 'wants-you' && r.askedAt === undefined) r.askedAt = Date.now()
  publish()
  return `${r.meta.label ?? r.s.meta.agent} is ${r.live.state}`
}
