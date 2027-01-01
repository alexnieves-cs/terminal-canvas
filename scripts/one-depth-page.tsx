/* A page with the real camera on it and a room full of things at three depths (M1220, M1221).
   `scripts/verify-one-depth.cjs` builds and drives it. By hand: run that once, then open
   out/one-depth-page/index.html?theme=dark in Chrome. ?big=5000 gives the change that many lines,
   ?lists=30 thirty lists that each write a line on every tick, ?writing leaves the first answer unfinished until one. */
import { useEffect, useRef, useState, type JSX } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { ZoomStage, type ZoomHandle } from '@renderer/one/camera/ZoomStage'
import type { OneEngine, Place } from '@renderer/one/contract'
import DepthPart, { ChangeDepth, Depth, DepthRoom, PlanDepth, readPatch, RunDepth, WordsDepth, type PlanStep } from '@renderer/one/depth'
import '@renderer/one/one.css'

const q = new URLSearchParams(location.search)
document.documentElement.dataset.theme = q.get('theme') ?? 'light'
const BIG = Number(q.get('big') ?? 240), LISTS = Number(q.get('lists') ?? 3)

const SAID = `Members can now take their recipes with them. The button is on the recipe list, and it writes one row for each recipe.

Names with commas stay in **one cell**, because \`toCsv\` quotes them the way spreadsheets expect. I tried it with your longest recipe and with one that has no steps at all.

## What I left alone

The old export at \`/api/export\` still answers, since the mobile app calls it. Remove it once that app has moved over.

1. The mobile app moves to the new address.
2. We watch the log for a week.
3. Then the old address goes.

\`\`\`ts
export const toCsv = (rows: Row[]): string => rows.map((r) => r.map(quote).join(',')).join('\\n')
\`\`\`

Tell me if you want the pictures in it too.`

const TEST = [...Array.from({ length: 40 }, (_, i) => ` ✓ src/export/case-${i}.test.ts (3 tests) ${i + 2}ms`),
  ' FAIL  src/export/csv.test.ts > two clicks in a row write one file', 'AssertionError: expected 2 to be 1', '  Expected: 1', '  Received: 2', '   at src/export/csv.test.ts:41:28', '',
  ' Test Files  1 failed | 40 passed (41)', '      Tests  1 failed | 122 passed (123)', '   Duration  4.18s'].join('\n')

const hunk = (at: number, n: number): string => {
  const lines = [` export function step${at}(rows: Row[]): string {`, `-  const out = rows.map((r) => r.join(','))`, `+  const out = rows.map((r) => r.map(quote).join(','))`, ' ', ...Array.from({ length: n }, (_, i) => `+  check(${i}, 'a line that was added in part ${at}')`), `   return out.join('\\n')`, ' }']
  const gone = lines.filter((l) => l[0] !== '+').length, came = lines.filter((l) => l[0] !== '-').length
  return `@@ -${at * 200 + 1},${gone} +${at * 200 + 1},${came} @@ export const quote\n${lines.join('\n')}`
}
const file = (path: string, parts: number, each: number): string => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${Array.from({ length: parts }, (_, i) => hunk(i, each)).join('\n')}`
const CHANGE = readPatch(['src/export/csv.ts', 'src/export/quote.ts', 'src/recipes/ExportButton.tsx', 'src/recipes/list.css', 'test/export/csv.test.ts'].map((p) => file(p, 4, Math.round(BIG / 20))).join('\n'))
const SMALL = readPatch('--- a/src/config.ts\n+++ b/src/config.ts\n@@ -8,3 +8,3 @@\n export const config = {\n-  retries: 3,\n+  retries: 5,\n   timeout: 20_000')

const PLAN: PlanStep[] = [
  { id: 'a', title: 'Export recipes to CSV', says: 'accepted by you', is: 'done' }, { id: 'b', title: 'Search that forgives typos', says: 'Bram is trying to break it', is: 'under way' },
  { id: 'c', title: 'Faster first load', says: 'asks which browsers count', is: 'waiting' }, { id: 'd', title: 'Print view for recipes', says: 'next', is: 'to come' }, { id: 'e', title: 'Share a recipe by link', says: 'after the print view', is: 'to come' }
]

type Swapped = 'a' | 'b' | 'less' | 'empty' | 'gone'
/** One that becomes another, runs empty or goes away, for a check to do in the middle of a pinch. */
function Swap(): JSX.Element | null {
  const [is, set] = useState<Swapped>('a')
  Object.assign(window, { swap: (x: Swapped) => { flushSync(() => set(x)) } })
  return is === 'gone' ? null : <ChangeDepth id={is === 'empty' || is === 'less' ? 'swap:a' : `swap:${is}`} start="line" files={is === 'empty' ? NONE : is === 'less' ? SMALL : CHANGE} name="Swapped" />
}
const NONE: never[] = []

function Column({ n, live }: { n: number; live: number }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const id = (k: string): string => `${n}:${k}`
  return (
    <div ref={box} className="col" data-col={n} style={{ overflowY: 'auto', height: LISTS > 3 ? 260 : '100%', padding: 16, borderRadius: 20, background: 'var(--z-sheet)', color: 'var(--z-ink)', display: 'grid', gap: 12, alignContent: 'start' }}>
      <p className="plain">Export recipes to CSV</p>
      <WordsDepth id={id('said')} name="What Ada said" text={SAID} live={n === 0 && q.get('writing') !== null && live === 0} />
      <RunDepth id={id('test')} command="npm test" output={TEST} state="error" />
      <ChangeDepth id={id('small')} files={SMALL} />
      <ChangeDepth id={id('change')} files={CHANGE} />
      <PlanDepth id={id('plan')} steps={PLAN} />
      <Depth id={id('outer')} name="A card with one in it" line="Ada wrote the export, and Bram ran it" short={<div style={{ padding: 8 }}><p data-at="w">Two things happened in it.</p><RunDepth start="line" id={id('inner')} command="node export.js" output={'wrote 41 recipes'} state="done" /></div>} full={<div style={{ padding: 8 }}><p data-at="w">Two things happened in it.</p><p>And a third.</p></div>} more="1 more thing" />
      {Array.from({ length: 6 }, (_, i) => <RunDepth key={i} id={id(`run${i}`)} command={`git log --stat -${i + 3}`} output={Array.from({ length: 30 + i }, (_, k) => `${k} changed`).join('\n')} state="done" />)}
      {n === 2 && LISTS === 3 && <Swap />}
      {LISTS > 3 && Array.from({ length: live }, (_, i) => <p key={i} className="live">line {i} of what it is writing</p>).slice(-30)}
      <p className="plain">The last line</p>
    </div>
  )
}

function Page(): JSX.Element {
  const [place, setPlace] = useState<Place>({ level: 'room', roomId: 'web' })
  const [live, setLive] = useState(0)
  const zoom = useRef<ZoomHandle>(null)
  Object.assign(window, { page: { go: (p: Place) => { flushSync(() => { setPlace(p) }) }, tick: () => { setLive((x) => x + 1) } } })
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (!e.defaultPrevented && (e.key === '+' || e.key === '-')) (window as unknown as { cameraKeys: number }).cameraKeys = ((window as unknown as { cameraKeys?: number }).cameraKeys ?? 0) + 1 }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="one" tabIndex={-1} data-eight data-level={place.level}>
      <main className="one__stage">
        <ZoomStage ref={zoom} place={place} go={setPlace} roomIds={['web', 'pay']} clear={{ top: 186, bottom: 132 }} lightsOf={() => []} nameOf={(p) => p.level}
          floor={() => <button data-room-card="web" onClick={() => setPlace({ level: 'room', roomId: 'web' })}>Web app</button>}
          part={(p) => <DepthRoom id={p.level === 'floor' ? '' : p.roomId}>
            <div style={{ boxSizing: 'border-box', height: '100%', padding: '64px 24px 24px', display: 'grid', gridTemplateColumns: `repeat(${LISTS > 3 ? 6 : LISTS}, minmax(0, 1fr))`, gap: 16, overflow: 'hidden' }}>
              {Array.from({ length: p.level === 'room' ? LISTS : p.level === 'screen' && p.panelId === 'terminal' ? 0 : 1 }, (_, n) => <Column key={n} n={n} live={live} />)}
            </div>
          </DepthRoom>} />
        <DepthPart engine={null as unknown as OneEngine} place={place} go={setPlace} shown />
      </main>
    </div>
  )
}
createRoot(document.getElementById('root') as HTMLElement).render(<Page />)
