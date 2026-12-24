/**
 * M1043. Every One zoom part in every state, over the ground it will stand on.
 * `npm run dev:web`, then /eight/. Not in the published site.
 *
 *   ?view=floor   the prototype's first screen, made of these parts (docs/eight/prototype/)
 *   ?view=parts   each part, each state
 *   ?view=thirty  thirty panes of text over a busy ground, for measuring
 *   &theme=light|dark
 *
 * The 7.x sheets load first on purpose: in the app these parts live beside them,
 * so a rule of theirs that leaks onto a button shows here too.
 */
import '@renderer/tokens.css'
import '@renderer/styles.css'
import { createRoot } from 'react-dom/client'
import { Suspense, useEffect, useRef, useState, type JSX, type ReactNode } from 'react'
import {
  AgentShape, BroughtCard, Button, Card, Chip, Choice, Ground, Headline, IconButton, LeadLine, LeadOrb, MARKS, PromptBar, Sheet,
  type EightTheme, type GroundHandle, type GroundLight, type Mark, type PromptAttachment, type PromptMark
} from '@renderer/eight'
import './gallery.css'

type View = 'floor' | 'parts' | 'thirty'
const ask = new URLSearchParams(location.search)
const WORDS: Record<Mark, string> = { build: 'Building', check: 'Checking', need: 'Waiting for you', done: 'Finished', fail: 'Stopped with an error', idle: 'Resting' }

interface Someone { name: string; form: number; hue: number; mark: Mark; progress: number | null }
const some = (name: string, form: number, hue: number, progress: number | null, mark: Mark = 'build'): Someone => ({ name, form, hue, progress, mark })
const ROOMS: { name: string; goal: string; need?: boolean; line: ReactNode; team: Someone[] }[] = [
  { name: 'Web app', goal: 'Members can take their recipes with them', need: true, line: <><b>Ada</b> brought you: Export recipes to CSV</>, team: [some('Ada', 0, 0, 0.13), some('Bram', 1, 1, 0.5), some('Cleo', 2, 2, 0.8), some('Dov', 3, 3, 0.9)] },
  { name: 'Payments', goal: 'No charge is ever taken twice', need: true, line: <><b>Edda</b> brought you: Stop the double charge on retry</>, team: [some('Edda', 1, 4, 0.15), some('Finn', 0, 5, 0.38), some('Gus', 0, 6, 0.8)] },
  { name: 'Mobile', goal: 'The app opens in under a second', line: <><b>Iris</b> to <b>Hugo</b>: Agreed. Tell me when there is something to break.</>, team: [some('Hugo', 2, 7, 0.7), some('Iris', 3, 0, 0.93), some('Jo', 1, 1, 0.68)] },
  { name: 'Search API', goal: 'Answers in 80 milliseconds', line: <><b>Kit</b> to <b>Lena</b>: Done on my side. Be hard on it.</>, team: [some('Kit', 0, 2, 0.85), some('Lena', 2, 3, 0.6, 'check'), some('Mo', 1, 4, 0.7), some('Nia', 3, 5, 0.87)] },
  { name: 'Infrastructure', goal: 'Anyone can roll back in a minute', need: true, line: <><b>Pia</b> asks: May I restart the staging database?</>, team: [some('Omar', 2, 6, 0.36), some('Pia', 0, 7, null, 'need'), some('Ravi', 1, 1, 0.58)] },
  { name: 'Docs and release', goal: 'Every release explains itself', line: <><b>Tess</b> to <b>Sol</b>: Agreed. Tell me when there is something to break.</>, team: [some('Sol', 1, 3, 0.77), some('Tess', 3, 2, 0.65), some('Uma', 0, 0, 0.84)] }
]

const NAMES: [RegExp, PromptMark['kind'], string][] = [[/\bPayments\b/g, 'room', 'Payments, a room'], [/\bAda\b/g, 'agent', 'Ada, an agent'], [/\bsrc\/export\.ts\b/g, 'file', 'src/export.ts, a file']]
/** The app finds these in what is on the page; here three names are known. */
const namesIn = (text: string): PromptMark[] => NAMES.flatMap(([word, kind, label]) => [...text.matchAll(word)].map((m) => ({ from: m.index, to: m.index + m[0].length, kind, label }))).sort((a, b) => a.from - b.from)

const shining = (id: string, x: number, y: number, state: Mark, radius: number, weight: number): GroundLight => ({ id, x, y, state, radius, weight })
/** On the floor each light stands at the edge of its room, so the colour shows in the gaps and not under the paper. */
function floorLights(root: HTMLElement): GroundLight[] {
  return ROOMS.flatMap((room, r) => {
    const b = root.querySelectorAll('.z8-card')[r]?.getBoundingClientRect()
    return b === undefined ? [] : room.team.map((a, i) => shining(a.name, b.left + b.width * (i + 0.5) / room.team.length, b.top + b.height * (i % 2 ? 0.1 : 0.95), room.need && i === 0 ? 'need' : a.mark, 150, 0.62))
  })
}
function partLights(root: HTMLElement): GroundLight[] {
  return [...root.querySelectorAll<HTMLElement>('.z8-agent[data-agent-id]')].flatMap((el) => {
    const b = el.getBoundingClientRect(), state = el.dataset.mark as Mark
    return b.width === 0 || state === 'idle' ? [] : [shining(el.dataset.agentId!, b.left + b.width / 2, b.top + b.height / 2, state, 200, 0.7)]
  }).slice(0, 32)
}

function Prompt({ start = '', files = [], ...rest }: { start?: string; files?: PromptAttachment[]; placeholder?: string; awake?: boolean; thinking?: boolean; onSent?: (text: string) => void }): JSX.Element {
  const [value, setValue] = useState(start)
  const [attached, setAttached] = useState(files)
  return (
    <PromptBar
      placeholder={rest.placeholder ?? 'Say what you want done'} value={value} onChange={setValue} attachments={attached} awake={rest.awake} thinking={rest.thinking}
      onStop={rest.thinking ? () => {} : undefined} onLead={() => {}} onSpeak={() => {}}
      marks={namesIn(value)} onOpenMark={(i) => rest.onSent?.(`opened ${namesIn(value)[i]!.label}`)}
      onSend={() => { rest.onSent?.(value); setValue(''); setAttached([]) }}
      onFiles={(list) => setAttached((a) => [...a, ...list.map((f, i) => ({ id: `${Date.now()}${i}`, name: f.name, kind: f.type.startsWith('image/') ? 'picture' as const : 'file' as const }))])}
      onRemoveAttachment={(id) => setAttached((a) => a.filter((x) => x.id !== id))}
    />
  )
}

function Floor(): JSX.Element {
  const page = useRef<HTMLDivElement>(null)
  const ground = useRef<GroundHandle>(null)
  const [lights, setLights] = useState<GroundLight[]>([])
  const [level, setLevel] = useState<'floor' | 'room' | 'screen'>('floor')
  const [line, setLine] = useState('Six rooms are staffed. I will move people as the work changes.')
  useEffect(() => {
    const read = (): void => { if (page.current) setLights(floorLights(page.current)) }
    read()
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  return (
    <div ref={page} className="g-floor">
      <Ground ref={ground} lights={lights} />
      <header><b>Fernhill</b><Choice label="Zoom level" look="sel" value={level} onChange={setLevel} options={[{ id: 'floor', label: 'Floor' }, { id: 'room', label: 'Room' }, { id: 'screen', label: 'Screen' }]} /><Chip mark="need" onClick={() => {}}>3 need you</Chip></header>
      <Headline lit="3 things need you." sub="19 agents are working, checking each other and staffing themselves">Good afternoon.</Headline>
      <main>
        {ROOMS.map((room) => (
          <Card key={room.name} needsYou={room.need} aria-label={room.name}>
            <h2>{room.name}</h2><p>{room.goal}</p>
            <div className="g-team">{room.team.map((a) => <AgentShape key={a.name} id={a.name} name={a.name} word={WORDS[a.mark]} mark={a.mark} progress={a.progress} look={{ form: a.form, hue: a.hue }} size={66} />)}</div>
            <p className="g-said" data-need={room.need}>{room.line}</p>
          </Card>
        ))}
      </main>
      <footer><LeadLine onUndo={line.startsWith('Started') ? () => setLine('Undone.') : undefined}>{line}</LeadLine><Prompt onSent={(t) => { setLine(`Started: ${t || 'the attached files'}`); ground.current?.ripple(innerWidth / 2, innerHeight - 50) }} /></footer>
    </div>
  )
}

const Row = ({ title, children, stack }: { title: string; children: ReactNode; stack?: boolean }): JSX.Element => (
  <Card className="g-row"><h3>{title}</h3><div data-stack={stack}>{children}</div></Card>
)
const Named = ({ word, children }: { word: string; children: ReactNode }): JSX.Element => <figure>{children}<figcaption>{word}</figcaption></figure>

function Parts(): JSX.Element {
  const page = useRef<HTMLDivElement>(null)
  const [lights, setLights] = useState<GroundLight[]>([])
  const [rule, setRule] = useState<'ask' | 'risky' | 'go'>('risky')
  const [open, setOpen] = useState(ask.has('modal'))
  const [progress, setProgress] = useState(0.62)
  useEffect(() => { const read = (): void => { if (page.current) setLights(partLights(page.current)) }; read(); window.addEventListener('scroll', read, { passive: true }); return () => window.removeEventListener('scroll', read) }, [])
  return (
    <div ref={page} className="g-parts">
      <div className="g-fixed"><Ground lights={lights} /></div>
      <Row title="Agent: each state">
        {MARKS.map((m) => <Named key={m} word={WORDS[m]}><AgentShape id={`state-${m}`} name="Ada" mark={m} progress={m === 'build' || m === 'check' ? progress : null} look={{ form: 0, hue: 4 }} size={84} /></Named>)}
        <Named word="Building, amount unknown"><AgentShape id="unknown" name="Bram" mark="build" progress={null} look={{ form: 1, hue: 1 }} size={84} /></Named>
        <Named word="Checking, amount unknown"><AgentShape id="unknown-check" name="Cleo" mark="check" progress={null} look={{ form: 2, hue: 2 }} size={84} /></Named>
        <Named word="With two helpers"><AgentShape id="helpers" name="Dov" mark="build" progress={0.4} helpers={2} look={{ form: 3, hue: 3 }} size={84} /></Named>
        <Named word="Away, handing work over"><AgentShape id="away" name="Edda" mark="build" progress={0.4} away look={{ form: 1, hue: 5 }} size={84} /></Named>
        <input type="range" min="0" max="1" step="0.01" value={progress} aria-label="Progress" onChange={(e) => setProgress(Number(e.target.value))} />
      </Row>
      <Row title="Agent: every form and color, and small">
        {Array.from({ length: 8 }, (_, i) => <AgentShape key={i} id={`h${i}`} name={'ABCDEFGH'[i]!} mark="idle" progress={null} look={{ form: i % 4, hue: i }} size={66} />)}
        {[46, 34, 24].map((s) => <AgentShape key={s} id={`s${s}`} name="Rae" mark="build" progress={0.7} look={{ form: 0, hue: 6 }} size={s} />)}
        <Named word="Gus, building"><AgentShape id="gus" name="Gus" mark="build" progress={0.5} size={46} /></Named>
      </Row>
      <Row title="Lead">
        <Named word="Working"><LeadOrb size={84} /></Named><Named word="Thinking"><LeadOrb size={84} energy={1} /></Named><Named word="At rest"><LeadOrb size={84} awake={false} /></Named>
        <LeadLine onUndo={() => {}}>Lent Cleo to Payments: the retry test needs a second pair of eyes</LeadLine>
      </Row>
      <Row title="Prompt bar" stack>
        <Named word="At rest"><Prompt awake={false} /></Named>
        <Named word="Agents working, text and files">
          <Prompt start={'Let members export every recipe they saved.\nKeep the photos, and make sure a comma in a name stays in one cell.\nAda should build it.'} files={[{ id: 'a', name: 'recipes-sample.csv', kind: 'file' }, { id: 'b', name: 'export-button.png', kind: 'picture' }, { id: 'c', name: 'all-photos.zip', kind: 'file', problem: 'is over 20 MB' }]} />
        </Named>
        <Named word="The lead is thinking"><Prompt thinking placeholder="Tell Payments what you want" /></Named>
      </Row>
      <Row title="Buttons">
        <Button look="main" big>Start</Button><Button look="main">Accept</Button><Button>See the proof</Button><Button look="danger">Throw it away</Button><Button look="quiet">Undo</Button><Button disabled>Merge</Button>
        <IconButton label="Attach"><Plus /></IconButton><IconButton label="Listening" on><Plus /></IconButton>
      </Row>
      <Row title="Chips and choices">
        {MARKS.map((m) => <Chip key={m} mark={m}>{WORDS[m]}</Chip>)}<Chip>4 files</Chip><Chip mark="need" onClick={() => {}}>3 need you</Chip>
        <Choice label="When to ask" value={rule} onChange={setRule} options={[{ id: 'ask', label: 'Ask me' }, { id: 'risky', label: 'Ask if risky' }, { id: 'go', label: 'Go ahead' }]} />
      </Row>
      <Row title="Brought to you" stack>
        <BroughtCard agent={{ id: 'ada', name: 'Ada', look: { form: 0, hue: 0 } }} title="Export recipes to CSV" why="I built it, Bram broke it once and I fixed the cause. Cleo read it cold."><Button look="main">Accept</Button><Button>See the proof</Button></BroughtCard>
        <BroughtCard agent={{ id: 'pia', name: 'Pia', look: { form: 0, hue: 7 } }} asks title="May I restart the staging database?"><Button look="main">Yes, once</Button><Button>No</Button></BroughtCard>
      </Row>
      <Row title="Card and sheet" stack>
        <Card needsYou><h3>A card with something for you</h3><p>Its paper warms. The words say it too.</p></Card>
        <Sheet title="What the lead has been doing" onClose={() => {}} actions={<><Button>Later</Button><Button look="main">Done</Button></>}><p>It hired Finn for Payments, because two people were waiting on a review.</p><p>It lent Cleo to Payments for one task.</p></Sheet>
        <Button onClick={() => setOpen(true)}>Open a sheet over everything</Button>
      </Row>
      {open && <Sheet modal title="Export recipes to CSV" onClose={() => setOpen(false)} actions={<><Button onClick={() => setOpen(false)}>Send it back</Button><Button look="main" onClick={() => setOpen(false)}>Accept</Button></>}><p>Members can take every recipe they saved with them, photos included.</p><label className="g-why">If you send it back, say why<input autoFocus /></label></Sheet>}
    </div>
  )
}
const Plus = (): JSX.Element => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>

/** Thirty opaque panes whose text keeps changing, as thirty live terminals would, over a ground with every light it can hold. */
function Thirty(): JSX.Element {
  const ground = useRef<GroundHandle>(null)
  const panes = useRef<HTMLDivElement>(null)
  const [lights, setLights] = useState<GroundLight[]>(() => Array.from({ length: 32 }, (_, i) => ({ id: String(i), x: (i % 8) * 190 + 60, y: Math.floor(i / 8) * 230 + 60, state: MARKS[i % 3]!, weight: 1 })))
  useEffect(() => {
    Object.assign(window, { eightGround: ground.current, eightLights: setLights })
    if (ask.has('quiet')) return undefined
    let n = 0
    const timer = setInterval(() => { const at = n++ % 30; const pre = panes.current?.children[at]?.lastElementChild; if (pre) pre.textContent = Array.from({ length: 9 }, (_, i) => `${n + i}  const row = await list.next(${n * 7 + i})`).join('\n') }, 33)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="g-thirty">
      <Ground ref={ground} lights={ask.has('quiet') ? [] : lights} />
      <main ref={panes}>{Array.from({ length: 30 }, (_, i) => <section key={i}><AgentShape id={`p${i}`} name={String.fromCharCode(65 + i % 26)} mark={ask.has('quiet') ? 'idle' : MARKS[i % 3]!} size={34} /><pre /></section>)}</main>
      <footer><Prompt awake={!ask.has('quiet')} /></footer>
    </div>
  )
}

let pause: Promise<void> | null = null
/** Not in the menu: arrangements the checks need and a person has no use for. */
function Edge(): JSX.Element {
  const [closed, setClosed] = useState('')
  const [, again] = useState(0)
  useEffect(() => {
    Object.assign(window, { eightPause: () => { let go = (): void => {}; pause = new Promise<void>((r) => { go = () => { pause = null; r() } }); again((n) => n + 1); return () => go() } })
  }, [])
  return (
    <>
      <Suspense fallback={<i>Waiting</i>}><Ground ref={(g) => { Object.assign(window, { eightGround: g }) }} lights={[{ id: 'a', x: 300, y: 200, state: 'build', weight: 1 }]} /><Pause /></Suspense>
      <Sheet modal title="Outer" onClose={() => setClosed((c) => `${c}outer `)}>
        {!closed.includes('inner') && <Sheet modal title="Inner" onClose={() => setClosed((c) => `${c}inner `)}><Button>In the inner one</Button></Sheet>}
      </Sheet>
      <input data-layer aria-label="A layer over the sheets" style={{ position: 'fixed', zIndex: 99 }} />
      <output>{closed}</output>
    </>
  )
}
function Pause(): null { if (pause !== null) throw pause; return null }

function Gallery(): JSX.Element {
  const [view, setView] = useState<View>((ask.get('view') as View | null) ?? 'parts')
  const [theme, setTheme] = useState<EightTheme>(ask.get('theme') === 'dark' ? 'dark' : 'light')
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  return (
    <div data-eight={theme} className="g-root" data-view={view}>
      {!ask.has('plain') && <nav className="g-tools">
        <Choice label="View" value={view} onChange={setView} options={[{ id: 'parts', label: 'Parts' }, { id: 'floor', label: 'Floor' }, { id: 'thirty', label: 'Thirty' }]} />
        <Choice label="Theme" value={theme} onChange={setTheme} options={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]} />
      </nav>}
      {ask.has('edge') ? <Edge /> : view === 'floor' ? <Floor /> : view === 'thirty' ? <Thirty /> : <Parts />}
    </div>
  )
}

document.documentElement.dataset.theme = ask.get('theme') === 'dark' ? 'dark' : 'light'
createRoot(document.getElementById('root')!).render(<Gallery />)
