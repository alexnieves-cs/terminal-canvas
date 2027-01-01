import { Fragment, useEffect, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import { AgentShape, Button } from '@renderer/eight'
import type { AgentId } from '@shared/rooms'
import { approvalHeadline } from '@renderer/chat/chat-model'
import { panelPath, shortPath } from '@renderer/palette/panel-name'
import type { PartProps, Place } from '../contract'
import { useRooms } from '../use-rooms'
import { useIsYours, YourScreen } from '../yours'
import { PACE, useScreenAgent, type ScreenAgent } from './agent'
import { MomentView } from './ChatWork'
import { Contents, Nothing, useStarted } from './Contents'
import { LentTerminal } from './LentTerminal'
import { OwnTerminal } from './OwnTerminal'
import { handBack, handBackChat, takeOver, takeOverChat, useHands } from './hands'
import { began } from './tell-room'

type AtScreen = PartProps & { place: Extract<Place, { level: 'screen' }> }

/**
 * M1121. One agent, full size, with the controls under it. While the camera is
 * at rest here (`shown`) a terminal is the real one, lent by its panel; on the
 * way in and out it is the picture, so nothing real is ever scaled or moved
 * mid flight.
 */
export function FullScreen(props: AtScreen): JSX.Element {
  // M1303. One the person opened themselves has no agent in it, so there is nobody to take it over from.
  return useIsYours(props.engine, props.place) ? <YourScreen {...props} /> : <AgentFull {...props} />
}

function AgentFull({ engine, place, go, shown }: AtScreen): JSX.Element {
  const { panelId } = place
  const { registry } = engine
  const agent = useScreenAgent(engine, panelId, shown ? PACE.full : null)
  const hands = useHands(panelId)
  const [asked, setAsked] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const take = useRef<HTMLButtonElement>(null)
  /** Handed back: the keyboard goes to the button that comes next, once it is there. */
  const back = useRef(false)
  const keep = useRef<HTMLButtonElement>(null)
  useStarted(registry, agent, shown)

  const running = agent.session?.status.kind === 'running'
  const over = agent.session?.status.kind === 'exited' || agent.session?.status.kind === 'error'
  const waiting = agent.kind === 'chat' ? (hands === null ? 0 : agent.queued) : registry.waiting(panelId)
  const lost = registry.undelivered(panelId)
  const next = useNext(engine, place)
  // The question is about the line as it is now: send the words, and it answers itself.
  const ask = asked && hands !== null && waiting > 0 && (agent.session?.unsent ?? 0) > 0

  // Arriving, the keyboard is on the one thing to do here. Not if something else already has it.
  // Taken over while the camera was still moving, that is the terminal: it was not here yet to be given it. Coming
  // back to one you have, it is Hand back.
  const inFlight = useRef(false)
  const pressedAt = useRef<EventTarget | null>(null)
  useEffect(() => {
    if (!shown) return
    const taken = inFlight.current && hands !== null
    inFlight.current = false
    if (document.activeElement !== document.body && !document.activeElement?.classList.contains('one')) return
    if (taken) registry.get(panelId)?.handle.focus()
    else if (place.outside !== true) take.current?.focus({ preventScroll: true })
  }, [shown])
  useEffect(() => { if (back.current && hands === null) { back.current = false; take.current?.focus({ preventScroll: true }) } })
  useEffect(() => { if (ask) keep.current?.focus({ preventScroll: true }) }, [ask])
  // The button that had the keyboard went: it goes to the one there now, not to nowhere, where ⌘ esc is not heard.
  useEffect(() => { if (shown && hands?.state === 'stopping' && document.activeElement === document.body) take.current?.focus({ preventScroll: true }) })
  // What the folder holds now is the agent's. From here on, what changes in it is the person's.
  const chat = agent.kind === 'chat'
  const folder = chat ? agent.folder : agent.session?.status.kind === 'running' ? agent.session.status.cwd : undefined
  const yours = hands?.state === 'yours'
  useEffect(() => { if (yours && folder !== undefined && folder !== '') began(engine.rooms, panelId, agent.id as AgentId, folder) }, [yours, folder, panelId, agent.id, engine.rooms])
  // What just happened is said, and then what the agent is doing again.
  useEffect(() => {
    if (note === null) return undefined
    const t = setTimeout(() => setNote(null), 6000)
    return () => clearTimeout(t)
  }, [note])

  // Pasted into a terminal that is only watched: the same answer as a letter.
  const refused = agent.session?.refused ?? 0
  const seen = useRef(refused)
  useEffect(() => { if (refused > seen.current) setNote(NUDGE); seen.current = refused }, [refused])

  const whose = { rooms: engine.rooms, id: agent.id as AgentId, folder: folder ?? '' }
  const start = (): void => {
    setNote(null)
    setAsked(false)
    if (chat) { void takeOverChat(panelId, whose).then((ok) => { if (!ok) setNote(`is not running, so there is nothing to take over`) }); return }
    if (!takeOver(registry, panelId)) return
    inFlight.current = !shown
    registry.get(panelId)?.handle.focus()
  }
  const give = (anyway = false): void => {
    if (chat) {
      const stopping = !yours
      void handBackChat(panelId).then((got) => {
        if (got === null) return
        const n = got.changed?.length
        const files = n === 1 ? '1 file' : `${n} files`
        setNote(stopping && n === 0 ? 'carries on'
          : got.told === 'later' ? 'has it again. It is over its budget, and hears what changed first when it runs again.'
          : n === undefined ? `has it again${got.told ? ', and was told to look for what changed' : ''}`
          : n === 0 ? 'has it again. No file changed, outside folders git ignores.'
          : got.told ? `has it again, and knows which ${n === 1 ? 'file' : files} changed` : `has it again. ${files} changed.`)
        back.current = true
      }, () => setNote('could not be handed back. Try again.'))
      return
    }
    const answer = handBack(registry, panelId, { anyway })
    if (answer.kind === 'unsent') { setAsked(true); return }
    setAsked(false)
    if (answer.kind === 'released' && answer.delivered > 0) setNote(`has it again, with ${messages(answer.delivered)} that waited.`)
    back.current = true
  }

  // Only forgotten once it is really on the clipboard.
  const copy = (): void => {
    navigator.clipboard.writeText(lost.join('\n\n')).then(() => { registry.forgetUndelivered(panelId); setNote('Copied') }, () => setNote('It could not be copied'))
  }
  // A key held down counts only where it was first pressed. The Return that opened this, or pressed Take over, would
  // go on to the next button and then to the program, and answer what that asks. On the way down: xterm lets no key come back up.
  const onRepeat = (e: KeyboardEvent): void => {
    if (!e.repeat) pressedAt.current = e.target
    else if (pressedAt.current !== e.target) { e.preventDefault(); e.stopPropagation() }
  }
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && e.metaKey) {
      if (hands === null) return
      e.preventDefault()
      e.stopPropagation()
      give()
      return
    }
    // A letter pressed at a terminal that is only being watched: say what it takes, instead of nothing.
    const letter = e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace'
    if (hands === null && running && letter && !e.metaKey && !e.ctrlKey && (e.target as Element).closest('.xterm') !== null) setNote(NUDGE)
  }
  // Asking, it says so first: the question itself is above, or in its terminal.
  const doing = agent.mark === 'need' ? `needs you${agent.line === '' ? '' : `: ${agent.line}`}` : agent.kind === 'terminal' && agent.line === '' ? (agent.tool === 'terminal' ? agent.word : `${agent.tool}, ${agent.word}`) : agent.line || agent.word

  return (
    <section className="zv-full" aria-label={`${agent.name}'s screen`} onKeyDownCapture={onRepeat} onKeyDown={onKey}>
      <div className="zv-screen" data-kind={agent.kind} data-mark={agent.mark} data-yours={hands !== null || undefined} data-full>
        <header className="zv-head">
          <b>{agent.panel === undefined ? '' : shortPath(panelPath(agent.panel) ?? '', 3)}</b>
          <span>{agent.tool}</span>
        </header>
        {agent.kind === 'terminal' && agent.session?.dormant === true
          ? <div className="zv-nothing"><p>{agent.name} is asleep.</p><Button look="main" onClick={() => engine.paletteActions.startPanel(panelId)}>Wake it</Button></div>
          : agent.kind === 'terminal' && shown && agent.session?.spawned === true
            ? <LentTerminal registry={registry} panelId={panelId} session={agent.session} />
            : chat ? <div className="zv-beside"><Feed agent={agent} panelId={panelId} />{shown && yours && folder !== undefined && folder !== '' && <OwnTerminal registry={registry} panelId={panelId} cwd={folder} />}</div> : <Contents engine={engine} panelId={panelId} live={false} agent={agent} />}
      </div>

      {agent.kind === 'chat' && <Asks engine={engine} panelId={panelId} />}

      {lost.length > 0 && <div className="zv-ask" role="alert">
        <div><b>{messages(lost.length)} {lost.length === 1 ? 'was' : 'were'} not sent.</b><p>{running ? 'A question opened first. Look at the line before you paste it again.' : 'Its program ended first.'}</p></div>
        <Button onClick={copy}>Copy {lost.length === 1 ? 'it' : 'them'}</Button>
        <Button onClick={() => registry.forgetUndelivered(panelId)}>Dismiss</Button>
      </div>}

      {agent.kind !== 'none' && <div className="zv-hud" role="group" aria-label="Controls" data-yours={hands !== null || undefined}>
        <AgentShape id={agent.id} name={agent.name} mark={agent.mark} size={40} />
        {ask
          ? <Fragment key="ask">
              <p role="alert"><b>You typed something you have not sent.</b> {waiting === 1 ? 'One message is waiting and would' : `${waiting} messages are waiting and would`} be sent with it.</p>
              <Button onClick={() => give(true)}>Hand back anyway</Button>
              <Button ref={keep} look="main" onClick={() => { setAsked(false); registry.get(panelId)?.handle.focus() }}>Keep the controls</Button>
            </Fragment>
          : <Fragment key="hud">
              {/* Said aloud: who has it, and what just happened. Not what it is doing, which changes all the time. */}
              <p>
                <b role="status">{hands === null ? agent.name : yours ? 'You have the controls' : `${agent.name} is stopping for you`}</b>{' '}
                {hands?.state === 'stopping' ? <span role="status">{hands.busy === undefined ? hands.cut ? 'One moment' : 'It finishes its turn first' : <>It finishes this first: <code>{hands.busy}</code></>}</span> : hands === null && note === null && waiting === 0
                  ? <span>{doing}</span>
                  : <span role="status" data-nudge={note === NUDGE || undefined}>{note ?? (waiting === 0 ? `${agent.name} is waiting` : hands !== null ? `${messages(waiting)} ${waiting === 1 ? 'waits' : 'wait'} for you to hand it back` : `${messages(waiting)} ${waiting === 1 ? 'waits' : 'wait'} ${registry.asking(panelId) ? 'until you answer its question' : !registry.ready(panelId) ? 'until it has started' : registry.inLines(panelId) ? 'until it can take several lines' : 'until the words on its line are sent'}`)}</span>}
              </p>
              {agent.kind === 'terminal' && hands === null && running && waiting > 0 && agent.mark !== 'need' && registry.ready(panelId) && <Button onClick={() => registry.sendNow(panelId)}>{registry.asking(panelId) ? 'Send anyway' : 'Send now'}</Button>}
              {next !== null && hands?.state !== 'stopping' && <Button onClick={() => go({ level: 'screen', roomId: place.roomId, panelId: next })}>Next</Button>}
              {chat && (hands === null
                ? agent.folder !== undefined && <Button key="take" ref={take} look="main" onClick={start}>Take over</Button>
                : yours
                  ? <Button key="give" ref={take} look="main" onClick={() => give()} aria-keyshortcuts="Meta+Escape">Hand back <kbd>⌘ esc</kbd></Button>
                  : <Fragment key="stopping">
                      <Button ref={hands.cut ? take : undefined} onClick={() => give()}>Never mind</Button>
                      {!hands.cut && <Button ref={take} look="main" onClick={() => { void takeOverChat(panelId, whose, true) }}>Stop it now</Button>}
                    </Fragment>)}
              {agent.kind === 'terminal' && (hands !== null
                ? <Button key="give" ref={take} look="main" onClick={() => give()} aria-keyshortcuts="Meta+Escape">Hand back <kbd>⌘ esc</kbd></Button>
                : running
                  ? <Button key="take" ref={take} look="main" onClick={start}>Take over</Button>
                  : over && <Button key="again" ref={take} look="main" onClick={() => engine.paletteActions.restartPanel(panelId)}>Start it again</Button>)}
            </Fragment>}
      </div>}
    </section>
  )
}

const NUDGE = 'Take over to type here'
const messages = (n: number): string => (n === 1 ? '1 message' : `${n} messages`)

/** The agent after this one in the room, among those with a screen. */
function useNext(engine: PartProps['engine'], place: AtScreen['place']): string | null {
  const room = useRooms(engine.rooms)?.find((r) => r.id === place.roomId)
  const open = (room?.team ?? []).flatMap((s) => (s.panelId !== undefined && s.lentTo === undefined && engine.panels.some((p) => p.rect.id === s.panelId) ? [s.panelId] : []))
  const next = open[(open.indexOf(place.panelId) + 1) % Math.max(1, open.length)]
  return next === undefined || next === place.panelId ? null : next
}

const PAGE = 60

/** Everything a chat agent did, newest at the bottom, staying there unless somebody scrolled up to read. */
function Feed({ agent, panelId }: { agent: ScreenAgent; panelId: string }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const inside = useRef<HTMLDivElement>(null)
  const low = useRef(true)
  const [pages, setPages] = useState(1)
  const list = agent.moments.slice(-PAGE * pages)
  // What was being read stays where it was, with the earlier ones above it.
  const from = useRef<number | null>(null)
  const earlier = (): void => { low.current = false; from.current = (box.current?.scrollHeight ?? 0) - (box.current?.scrollTop ?? 0); setPages((p) => p + 1) }
  useLayoutEffect(() => {
    if (from.current !== null && box.current !== null) box.current.scrollTop = box.current.scrollHeight - from.current
    from.current = null
  }, [pages])
  useLayoutEffect(() => {
    const el = box.current
    if (el === null || inside.current === null) return undefined
    const stay = (): void => { if (low.current) el.scrollTop = el.scrollHeight }
    stay()
    const grew = new ResizeObserver(stay)
    grew.observe(inside.current)
    grew.observe(el)
    return () => grew.disconnect()
  }, [])
  return (
    <div ref={box} className="zv-feed" tabIndex={0} role="log" aria-label={`What ${agent.name} did`} aria-live="off"
      onScroll={(e) => { const el = e.currentTarget; low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24 }}>
      <div ref={inside}>
        {agent.moments.length === 0 && <Nothing>{agent.name} has not done anything yet.</Nothing>}
        {list.length < agent.moments.length && <Button look="quiet" onClick={earlier}>Show earlier</Button>}
        {list.map((m) => <MomentView key={m.id} moment={m} room={Infinity} panel={panelId} />)}
      </div>
    </div>
  )
}

/** What it is asking, where it is being watched, answered by the door every other place uses. */
function Asks({ engine, panelId }: { engine: PartProps['engine']; panelId: string }): JSX.Element | null {
  const ask = engine.pendingApprovals.find((a) => a.id === panelId)
  if (ask === undefined) return null
  const what = ask.action ?? ask.argument
  return (
    <div className="zv-ask" role="alert">
      <div><b>May I {approvalHeadline(ask.toolName)}?</b>{ask.actionIsCode === false ? <p>{what}</p> : <code>{what}</code>}{ask.rest !== undefined && <code>{ask.rest}</code>}</div>
      <Button onClick={() => engine.paletteActions.answerApproval(panelId, ask.requestId, false)}>No</Button>
      <Button look="main" onClick={() => engine.paletteActions.answerApproval(panelId, ask.requestId, true)}>Allow</Button>
    </div>
  )
}
