import { useEffect, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react'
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
  const [ask, setAsk] = useState<number | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [nudge, setNudge] = useState(0)
  const take = useRef<HTMLButtonElement>(null)
  useStarted(registry, agent)

  const alive = agent.session?.status.kind === 'running' || agent.session?.status.kind === 'starting'
  const ended = hands !== null && !alive
  const waiting = registry.waiting(panelId)
  const next = useNext(engine, place)

  // Arriving, the keyboard is on the one thing to do here. Not if something else already has it.
  useEffect(() => { if (shown && (document.activeElement === document.body || document.activeElement?.classList.contains('one'))) take.current?.focus({ preventScroll: true }) }, [shown])

  const start = (): void => {
    setNote(null)
    if (takeOver(registry, panelId)) registry.get(panelId)?.handle.focus()
  }
  const give = (anyway = false): void => {
    const answer = handBack(registry, panelId, { anyway })
    if (answer.kind === 'unsent') { setAsk(answer.waiting); return }
    setAsk(null)
    if (answer.kind === 'ended') setNote(answer.undelivered.length === 0 ? 'Its program ended.' : `Its program ended before ${messages(answer.undelivered.length)} could go in.`)
    if (answer.kind === 'released' && answer.delivered > 0) setNote(`${agent.name} has it again, with ${messages(answer.delivered)} that waited.`)
    take.current?.focus({ preventScroll: true })
  }
  useEffect(() => { if (ended) give(true) }, [ended]) // eslint-disable-line react-hooks/exhaustive-deps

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
    if (hands === null && agent.kind === 'terminal' && letter && !e.metaKey && !e.ctrlKey && (e.target as Element).closest('.xterm') !== null) setNudge((n) => n + 1)
  }

  return (
    <section className="zv-full" aria-label={`${agent.name}'s screen`} onKeyDown={onKey}>
      <div className="zv-screen" data-kind={agent.kind} data-mark={agent.mark} data-yours={hands !== null || undefined} data-full>
        <header className="zv-head">
          <b>{agent.panel === undefined ? '' : shortPath(panelPath(agent.panel) ?? '', 3)}</b>
          <span>{agent.kind === 'terminal' ? 'terminal' : agent.kind === 'chat' ? 'conversation' : ''}</span>
        </header>
        {agent.kind === 'terminal' && agent.session?.dormant === true
          ? <div className="zv-nothing"><p>{agent.name} is asleep.</p><Button look="main" onClick={() => engine.paletteActions.startPanel(panelId)}>Wake it</Button></div>
          : agent.kind === 'terminal' && shown && agent.session?.spawned === true
            ? <LentTerminal registry={registry} panelId={panelId} session={agent.session} />
            : agent.kind === 'chat' ? <Feed agent={agent} /> : <Contents engine={engine} panelId={panelId} live={false} agent={agent} />}
      </div>

      {agent.kind === 'chat' && <Asks engine={engine} panelId={panelId} />}

      <div className="zv-hud" role="group" aria-label="Controls" data-yours={hands !== null || undefined}>
        <AgentShape id={agent.id} name={agent.name} mark={agent.mark} size={40} />
        {ask !== null
          ? <>
              <p role="alert"><b>You typed something you have not sent.</b> {ask === 1 ? 'One message is waiting and would' : `${ask} messages are waiting and would`} land on the same line.</p>
              <Button onClick={() => { setAsk(null); registry.get(panelId)?.handle.focus() }}>Keep the controls</Button>
              <Button look="main" onClick={() => give(true)}>Hand back anyway</Button>
            </>
          : <>
              <p aria-live="polite">
                {hands !== null
                  ? <><b>You have the controls</b> <span>{waiting === 0 ? `${agent.name} is waiting` : `${messages(waiting)} ${waiting === 1 ? 'waits' : 'wait'} for you to hand it back`}</span></>
                  : <><b>{agent.name}</b> <span key={nudge} data-nudge={nudge > 0 || undefined}>{nudge > 0 ? 'Take over to type here' : note ?? (agent.line || agent.word)}</span></>}
              </p>
              {next !== null && <Button onClick={() => go({ ...place, panelId: next })}>Next</Button>}
              {agent.kind === 'terminal' && (hands !== null
                ? <Button ref={take} look="main" onClick={() => give()} aria-keyshortcuts="Meta+Escape">Hand back <kbd>⌘ esc</kbd></Button>
                : alive
                  ? <Button ref={take} look="main" onClick={start}>Take over</Button>
                  : agent.session?.spawned === true && <Button ref={take} look="main" onClick={() => engine.paletteActions.restartPanel(panelId)}>Start it again</Button>)}
            </>}
      </div>
    </section>
  )
}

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
  if (agent.moments.length === 0) return <Nothing>{agent.name} has not done anything yet.</Nothing>
  return (
    <div ref={box} className="zv-feed" tabIndex={0} role="log" aria-label={`What ${agent.name} did`} aria-live="off"
      onScroll={(e) => { const el = e.currentTarget; low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24 }}>
      <div ref={inside}>
        {list.length < agent.moments.length && <Button look="quiet" onClick={() => { low.current = false; setPages((p) => p + 1) }}>Show earlier</Button>}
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
    <div className="zv-ask" role="group" aria-label="It is asking you">
      <div><b>May I {approvalHeadline(ask.toolName)}?</b>{ask.actionIsCode === false ? <p>{what}</p> : <code>{what}</code>}{ask.rest !== undefined && <code>{ask.rest}</code>}</div>
      <Button onClick={() => engine.paletteActions.answerApproval(panelId, ask.requestId, false)}>No</Button>
      <Button look="main" onClick={() => engine.paletteActions.answerApproval(panelId, ask.requestId, true)}>Allow</Button>
    </div>
  )
}
