import { Fragment, useEffect, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import { AgentShape, Button } from '@renderer/eight'
import { approvalHeadline } from '@renderer/chat/chat-model'
import { panelPath, shortPath } from '@renderer/palette/panel-name'
import type { Registry } from '@renderer/session/session-registry'
import type { PartProps, Place } from '../contract'
import { useRooms } from '../use-rooms'
import { PACE, useScreenAgent, type ScreenAgent } from './agent'
import { MomentView } from './ChatWork'
import { Contents, Nothing, useStarted } from './Contents'
import { paperOf } from './TerminalPicture'
import { handBack, takeOver, useHands } from './hands'

type AtScreen = PartProps & { place: Extract<Place, { level: 'screen' }> }

/**
 * M1121. One agent, full size, with the controls under it. While the camera is
 * at rest here (`shown`) a terminal is the real one, lent by its panel; on the
 * way in and out it is the picture, so nothing real is ever scaled or moved
 * mid flight.
 */
export function FullScreen({ engine, place, go, shown }: AtScreen): JSX.Element {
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
  const waiting = registry.waiting(panelId)
  const lost = registry.undelivered(panelId)
  const next = useNext(engine, place)
  // The question is about the line as it is now: send the words, and it answers itself.
  const ask = asked && hands !== null && waiting > 0 && (agent.session?.unsent ?? 0) > 0

  // Arriving, the keyboard is on the one thing to do here. Not if something else already has it.
  useEffect(() => { if (shown && (document.activeElement === document.body || document.activeElement?.classList.contains('one'))) take.current?.focus({ preventScroll: true }) }, [shown])
  useEffect(() => { if (back.current && hands === null) { back.current = false; take.current?.focus({ preventScroll: true }) } })
  useEffect(() => { if (ask) keep.current?.focus({ preventScroll: true }) }, [ask])
  // What just happened is said, and then what the agent is doing again.
  useEffect(() => {
    if (note === null) return undefined
    const t = setTimeout(() => setNote(null), 6000)
    return () => clearTimeout(t)
  }, [note])

  const start = (): void => {
    setNote(null)
    setAsked(false)
    if (takeOver(registry, panelId)) registry.get(panelId)?.handle.focus()
  }
  const give = (anyway = false): void => {
    const answer = handBack(registry, panelId, { anyway })
    if (answer.kind === 'unsent') { setAsked(true); return }
    setAsked(false)
    if (answer.kind === 'released' && answer.delivered > 0) setNote(`${agent.name} has it again, with ${messages(answer.delivered)} that waited.`)
    back.current = true
  }

  // Only forgotten once it is really on the clipboard.
  const copy = (): void => {
    navigator.clipboard.writeText(lost.join('\n\n')).then(() => { registry.forgetUndelivered(panelId); setNote('Copied') }, () => setNote('It could not be copied'))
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
    <section className="zv-full" aria-label={`${agent.name}'s screen`} onKeyDown={onKey}>
      <div className="zv-screen" data-kind={agent.kind} data-mark={agent.mark} data-yours={hands !== null || undefined} data-full>
        <header className="zv-head">
          <b>{agent.panel === undefined ? '' : shortPath(panelPath(agent.panel) ?? '', 3)}</b>
          <span>{agent.tool}</span>
        </header>
        {agent.kind === 'terminal' && agent.session?.dormant === true
          ? <div className="zv-nothing"><p>{agent.name} is asleep.</p><Button look="main" onClick={() => engine.paletteActions.startPanel(panelId)}>Wake it</Button></div>
          : agent.kind === 'terminal' && shown && agent.session?.spawned === true
            ? <LentTerminal registry={registry} panelId={panelId} session={agent.session} />
            : agent.kind === 'chat' ? <Feed agent={agent} /> : <Contents engine={engine} panelId={panelId} live={false} agent={agent} />}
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
                <b role="status">{hands !== null ? 'You have the controls' : agent.name}</b>{' '}
                {hands === null && note === null && waiting === 0
                  ? <span>{doing}</span>
                  : <span role="status" data-nudge={note === NUDGE || undefined}>{note ?? (waiting === 0 ? `${agent.name} is waiting` : hands !== null ? `${messages(waiting)} ${waiting === 1 ? 'waits' : 'wait'} for you to hand it back` : `${messages(waiting)} ${waiting === 1 ? 'waits' : 'wait'} ${registry.asking(panelId) ? 'until you answer its question' : !registry.ready(panelId) ? 'until it has started' : registry.inLines(panelId) ? 'until it can take several lines' : 'until the words on its line are sent'}`)}</span>}
              </p>
              {agent.kind === 'terminal' && hands === null && running && waiting > 0 && agent.mark !== 'need' && registry.ready(panelId) && <Button onClick={() => registry.sendNow(panelId)}>{registry.asking(panelId) ? 'Send anyway' : 'Send now'}</Button>}
              {next !== null && <Button onClick={() => go({ ...place, panelId: next })}>Next</Button>}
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

/** The panel's own terminal, here while this is mounted. */
function LentTerminal({ registry, panelId, session }: { registry: Registry; panelId: string; session: NonNullable<ScreenAgent['session']> }): JSX.Element {
  const slot = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = slot.current
    if (el === null) return undefined
    const giveBack = registry.lend(panelId, el)
    const sized = new ResizeObserver(() => registry.resize(panelId, el))
    sized.observe(el)
    return () => { sized.disconnect(); giveBack?.() }
    // The session, not only its id: a restart makes a new terminal under the same one.
  }, [registry, panelId, session])
  return <div ref={slot} className="zv-term" style={{ background: paperOf(registry, panelId).ground }} />
}

const PAGE = 60

/** Everything a chat agent did, newest at the bottom, staying there unless somebody scrolled up to read. */
function Feed({ agent }: { agent: ScreenAgent }): JSX.Element {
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
        {list.map((m) => <MomentView key={m.id} moment={m} room={Infinity} />)}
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
