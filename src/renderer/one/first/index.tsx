import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { Button, Headline, IconButton } from '@renderer/eight'
import type { EnvReport } from '@shared/env-report'
import { SKYLINE } from '@shared/practice'
import type { PartProps } from '../contract'
import { deskFor } from '../lead/desk-for'
import { useRooms } from '../use-rooms'
import { firstIsBehind, useNewHere } from './new-here'
import { Hints } from './Hints'
import { pictureOf, roomSeen, useFirst } from './progress'
import { SKYLINE_BEFORE } from './skyline-before'
import { wayIn } from './way-in'
import './first.css'

/**
 * M1291. THE WAY IN. Somebody with no rooms and nothing on the canvas is shown
 * one thing to do: a small project with one thing missing, and the button that
 * asks for it. The button spends money (the lead plans with your Claude Code),
 * so nothing here starts without a press, and the plan it leads to waits too.
 * With no agent here yet, the picture opens the practice room instead (M1292).
 */
export default function FirstPart(props: PartProps): JSX.Element | null {
  const { engine, place, go } = props
  const now = useRef(engine.workspaceId)
  now.current = engine.workspaceId
  const rooms = useRooms(engine.rooms)
  const some = rooms !== null && rooms.length > 0
  // The workspace that was seen with no rooms: one that appears there is their first, and is explained as it goes (M1293).
  const empty = useRef<PartProps['engine']['rooms']>(null)
  if (rooms?.length === 0) empty.current = engine.rooms
  const roomId = rooms?.[0]?.id
  useEffect(() => { if (roomId !== undefined) { roomSeen(roomId, empty.current === engine.rooms); firstIsBehind() } }, [roomId, engine.rooms])
  const first = useFirst()
  const here = useNewHere(engine)
  if (some && first != null) return <Hints {...props} first={first} />
  if (place.level !== 'floor' || !here) return null
  // The card leaves as its room arrives, a moment before it goes there. Gone to another workspace meanwhile, it stays where the person is.
  const from = engine.workspaceId
  return <WayInCard key={from} {...props} go={(to) => { if (now.current === from) go(to) }} />
}

function WayInCard({ engine, go }: PartProps): JSX.Element {
  const [report, setReport] = useState<EnvReport | null>()
  const [passed, setPassed] = useState(false)
  const [own, setOwn] = useState(false)
  /** The line that was copied, or that could not be: another line is another copy. */
  const [copied, setCopied] = useState<{ line: string; went: boolean }>()
  const [again, setAgain] = useState<'looking' | 'looked' | 'silent'>()
  const [busy, setBusy] = useState(false)
  const [trouble, setTrouble] = useState<string>()
  const here = useRef(true)
  const asking = useRef(false), starting = useRef(false)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  const look = useCallback((anew: boolean): void => {
    if (asking.current) return
    asking.current = true
    if (anew) setAgain('looking')
    window.canvas.env.report(anew).then((r) => r, () => null).then((r) => { asking.current = false; if (here.current) { setReport((had) => (had != null && wayIn(r).kind === 'unsure' ? had : r)); if (anew) setAgain(wayIn(r).kind === 'unsure' ? 'silent' : 'looked') } })
  }, [])
  useEffect(() => { look(false) }, [look])

  const found = wayIn(report)
  const step = !passed && (found.kind === 'install' || found.kind === 'sign-in') ? found : undefined
  const stuck = step !== undefined
  // The button that was pressed goes with its step; the keyboard goes to the next one and not to nowhere.
  const kind = step?.kind, card = useRef<HTMLElement>(null), stepWas = useRef(kind)
  useEffect(() => {
    if (stepWas.current === kind) return
    stepWas.current = kind
    if (document.activeElement === null || document.activeElement === document.body) card.current?.querySelector<HTMLElement>('.one-first__do button')?.focus({ preventScroll: true })
  }, [kind])
  // They have been to Terminal and come back: look again, so that nobody has to be told to press something.
  useEffect(() => {
    if (!stuck) return undefined
    const back = (): void => look(true)
    window.addEventListener('focus', back)
    return () => window.removeEventListener('focus', back)
  }, [stuck, look])

  const start = async (): Promise<void> => {
    // A ref, because a second press comes before the first has been drawn.
    if (starting.current) return
    starting.current = true
    setBusy(true)
    setTrouble(undefined)
    try {
      const made = await window.canvas.practice.prepare('skyline')
      if (made.kind === 'refused') { if (here.current) setTrouble(made.reason); return }
      // Another workspace is open by now: the room would be made where nobody is looking.
      if (!here.current) return
      const asked = await deskFor(engine).ask({ goal: SKYLINE.goal, folder: made.dir, name: SKYLINE.room, rule: 'ask' })
      if (!asked.ok) { if (here.current) setTrouble(asked.reason); return }
      roomSeen(asked.value.roomId, true)
      pictureOf(asked.value.roomId, made.dir)
      go({ level: 'room', roomId: asked.value.roomId })
    } catch (e) {
      if (here.current) setTrouble(e instanceof Error ? e.message : String(e))
    } finally { starting.current = false; if (here.current) setBusy(false) }
  }
  const copy = (command: string): void => { setOwn(false); navigator.clipboard.writeText(command).then(() => setCopied({ line: command, went: true }), () => setCopied({ line: command, went: false })) }
  const toBar = (event: { currentTarget: Element }): void => event.currentTarget.closest('.one')?.querySelector<HTMLElement>('.z8-prompt textarea')?.focus()
  const mine = (event: { currentTarget: Element }): void => { setOwn(true); setCopied(undefined); toBar(event) }
  // Not while the room is being made: it would come all the same, to somebody who had said no.
  const away = (event: { currentTarget: Element }): void => { if (starting.current) return; toBar(event); firstIsBehind() }

  const theirs = copied?.line === step?.command ? copied : undefined
  const note = step !== undefined
    ? own ? `Say what you want done below. The work can start once ${step.kind === 'install' ? 'Claude Code is here' : 'you are signed in'}.`
      : theirs?.went === false ? 'It could not be copied. Select the line and copy it.'
      : again === 'looking' ? 'Looking again.'
      : again === 'silent' ? 'This computer did not answer. Check again in a moment.'
      : `${again === 'looked' ? `Looked again: ${step.kind === 'install' ? 'it is not here yet' : 'no sign-in yet'}. ` : ''}Come back here when that is done. This window checks by itself.`
    : found.kind === 'looking' ? 'Looking for Claude Code on this computer.'
    : own ? 'Say what you want done below. Start asks which folder your project is in, and your files stay as they are until you accept the change.'
    : found.kind === 'ready' || found.kind === 'unsure' ? found.line : ''

  return (
    <section ref={card} className="one-first" aria-label="Your first room">
      <figure className="one-first__picture">
        <img src={`data:image/svg+xml,${encodeURIComponent(SKYLINE_BEFORE)}`} alt="A small city at dusk. Each building is a letter of the name Ada Byron." />
        {step === undefined ? <figcaption>The name goes here</figcaption>
          : <Button className="one-first__practice" onClick={() => { window.canvas.practice.room().catch((e: unknown) => setTrouble(e instanceof Error ? e.message : String(e))) }}>See a practice room</Button>}
      </figure>
      <div className="one-first__words">
        {step === undefined ? (
          <>
            <Headline>Make your first change.</Headline>
            <p>This small project draws a name as a city, but the name is missing. Agents build it, try to break it and show you proof.</p>
            <p className="one-first__ask">“{SKYLINE.goal}”</p>
          </>
        ) : (
          <>
            <Headline>{step.title}.</Headline>
            <p>{step.why}</p>
            <code className="one-first__line" tabIndex={0} role="textbox" aria-readonly aria-label="The line to paste">{step.command}</code>
          </>
        )}
        <div className="one-first__do">
          {step === undefined
            ? <Button look="main" big aria-disabled={busy || found.kind === 'looking' || undefined} onClick={() => { if (found.kind !== 'looking') void start() }}>{busy ? 'Making the project' : 'Ask for it'}</Button>
            : <>
                <Button look="main" big onClick={() => copy(step.command)}>{theirs?.went === true ? 'Copied' : 'Copy'}</Button>
                <Button big onClick={() => { setOwn(false); look(true) }}>Check again</Button>
                {step.kind === 'sign-in' && <Button look="quiet" onClick={() => setPassed(true)}>I am signed in</Button>}
              </>}
          <Button look="quiet" onClick={mine}>Use my own project</Button>
        </div>
        {step === undefined && <p className="one-first__cost">Asking uses a little of your Claude plan or key. Nothing is built until you say yes to a plan.</p>}
        <p className="one-first__note" role="status">
          {note}
        </p>
        <p className="one-first__trouble" role="alert">{trouble}</p>
      </div>
      <IconButton className="one-first__away" label="Not now" aria-disabled={busy || undefined} onClick={away}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg></IconButton>
    </section>
  )
}
