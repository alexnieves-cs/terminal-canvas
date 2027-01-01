import { useId, useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react'
import { AgentShape, BroughtCard, Button } from '@renderer/eight'
import { approvalAction } from '@renderer/chat/chat-model'
import { getChat } from '@renderer/chat/chat-store'
import { handoverState, roomPaused, type WaitingItem } from '@shared/rooms'
import { roomWaitingOf } from '@renderer/rules/ask-room'
import { Markdown } from '@renderer/chat/Markdown'
import { Depth } from '../depth'
import { Waits } from '../agents/Waits'
import { takesWork, whoGoesOn, whoHad } from '@shared/lead'
import { answerAsk, drop, giveTo, sendBack, unblock, unblockable } from './acts'
import type { InRoom } from './shared'
import { bringerOf, plainly, storyOf, talkOf, type Line } from './view'

type Props = InRoom & { waiting: readonly WaitingItem[]; onHand: (itemId: string) => void; problem: string | null }

const keyOf = (w: WaitingItem): string => ('itemId' in w ? `${w.kind}/${w.itemId}` : w.kind === 'request' ? `request/${w.requestId}` : `question/${w.questionId}`)

/** What they bring you, and under it what they say to each other. */
export function Between(props: Props): JSX.Element {
  const { room, name, waiting, problem } = props
  const lines = useMemo(() => talkOf(room), [room])
  const feed = useRef<HTMLDivElement>(null)
  const low = useRef(true)
  const all = useRef<HTMLElement>(null), inside = useRef(false)
  // It follows the newest line, unless you have gone up to read an older one.
  useLayoutEffect(() => { const el = feed.current; if (el !== null && low.current) el.scrollTop = el.scrollHeight }, [lines, waiting.length])
  // Opened, what somebody said can push the newest line out of sight. That is reading too: it lets go of the newest.
  useLayoutEffect(() => {
    const el = feed.current
    if (el === null) return undefined
    const grew = new ResizeObserver((sizes) => {
      if (!low.current) return
      // The room itself became smaller: that is nobody opening anything.
      if (sizes.some((s) => s.target === el) || el.querySelector('[data-moving], [data-depth="full"]') === null) el.scrollTop = el.scrollHeight
      else low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    })
    for (const x of [el, el.firstElementChild]) if (x !== null) grew.observe(x)
    return () => grew.disconnect()
  }, [lines.length === 0])
  // The button you pressed goes with what it answered. Focus then goes to the next card, never to a button in it:
  // Enter held down on one answer would give the next one too, unread.
  useLayoutEffect(() => {
    if (!inside.current || props.busy || document.activeElement !== document.body) return
    ;(all.current?.querySelector<HTMLElement>('.room__brought > div') ?? feed.current)?.focus({ preventScroll: true })
  })
  return (
    <section className="room__talk" ref={all} aria-label="What needs you, and what they say" onFocus={() => { inside.current = true }} onBlur={(e) => { 
      const left = e.target, to = e.relatedTarget
      if (to !== null) { if (!e.currentTarget.contains(to)) inside.current = false; return }
      // Still there and still in use, so you left it yourself, by a click on nothing. That is not a card that went away.
      queueMicrotask(() => { if (left.isConnected && !left.matches(':disabled')) inside.current = false })
    }}>
      {problem !== null && <p className="room__problem" role="alert">{problem}</p>}
      {roomPaused(waiting) && <p className="room__pause" role="status">Nothing new starts here while two or more things wait for you.</p>}
      <Waits room={room} title={props.title} />
      {waiting.length > 0 && <div className="room__brought">{waiting.map((w) => <div key={keyOf(w)} tabIndex={-1} role="group" aria-label="This waits for you" data-proof-of={'itemId' in w && handoverState(room.handovers.find((h) => h.itemId === w.itemId)).stage === 'deciding' ? w.itemId : undefined}><Brought {...props} w={w} /></div>)}</div>}
      <h2>Between the agents</h2>
      <div className="room__feed" ref={feed} tabIndex={0} role="log" aria-label="Between the agents" onScroll={(e) => { const el = e.currentTarget; low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}>
        {lines.length === 0 ? <p className="room__quiet">Nothing has been handed over yet.</p> : <ol>{lines.map((l) => <Said key={l.key} id={`${room.id}/${l.key}`} l={l} name={name} />)}</ol>}
      </div>
    </section>
  )
}

function Said({ id, l, name }: { id: string; l: Line; name: InRoom['name'] }): JSX.Element {
  const who = (s: Line['from']): string => (s === 'you' ? 'You' : name(s))
  return (
    <li>
      {l.from === 'you' ? <span className="room__you" aria-hidden="true" /> : <AgentShape id={l.from} name={name(l.from)} mark="idle" size={26} />}
      <div data-more={l.whole === undefined ? undefined : ''}><p><b>{who(l.from)}</b>{l.to !== undefined && <> to <b>{l.to === 'you' ? 'you' : name(l.to)}</b></>}</p>{l.whole === undefined ? <p>{l.text}</p> : <Depth id={id} name={`What ${who(l.from)} said: ${l.text.slice(0, 48)}`} title={false} line={<p>{l.text}</p>} full={() => <Whole all={l.whole ?? []} cut={l.cut === true} />} />}{l.breaks && <small>Breaks a rule you made</small>}</div>
    </li>
  )
}

/** All of what somebody said, or everything they found, in their words. */
const Whole = ({ all, cut }: { all: readonly string[]; cut: boolean }): JSX.Element => (
  <div className="zd-words">{all.length === 1 ? <Markdown text={all[0] ?? ''} /> : <ol className="room__found">{all.map((x, i) => <li key={i}><Markdown text={x} /></li>)}</ol>}{cut && <p className="room__cut">This is as much as the room keeps. If there was more, it is on the agent’s own screen.</p>}</div>
)

function Brought(props: Props & { w: WaitingItem }): JSX.Element | null {
  const { engine, room, name, title, act, busy, go, onHand, w } = props
  const [words, setWords] = useState<string | null>(null)
  const field = useId(), wrote = useRef(false)
  const who = bringerOf(room, w)
  const agent = { id: who ?? room.id, name: who === undefined ? 'The room' : name(who) }

  if (w.kind === 'request' || w.kind === 'question') {
    const panelId = room.team.find((s) => s.agentId === w.agentId)?.panelId
    const asked = panelId === undefined ? undefined : getChat(panelId).snapshot?.pending.find((p) => p.requestId === (w.kind === 'request' ? w.requestId : w.questionId))
    if (panelId === undefined || asked === undefined) return null
    const see = (): void => go({ level: 'screen', roomId: room.id, panelId })
    if (w.kind === 'question') return <BroughtCard agent={agent} asks title={plainly(questionIn(asked.input) ?? 'A question for you', 160)}><Button look="main" onClick={see}>Answer</Button></BroughtCard>
    const itemId = room.handovers.find((h) => handoverState(h).agent === w.agentId)?.itemId
    const what = approvalAction(asked.input)
    return (
      <BroughtCard agent={agent} asks title={`May I use ${asked.toolName}?`} why={<>{what.action !== '' && <code>{what.action}</code>}{what.rest !== undefined && <code>{what.rest}</code>}{w.why !== '' && <span>{w.why}</span>}</>}>
        <Button look="main" onClick={() => answerAsk(panelId, asked.requestId, true, agent.name, itemId)}>Allow once</Button>
        <Button onClick={() => answerAsk(panelId, asked.requestId, false, agent.name, itemId)}>Do not allow</Button>
        <Button look="quiet" onClick={see}>See its screen</Button>
      </BroughtCard>
    )
  }

  const { itemId } = w
  // Finished, and something is in the way of landing it. There is nobody to give it to: it is yours, as any finished work is.
  const held = w.kind === 'blocked' && handoverState(room.handovers.find((h) => h.itemId === itemId)).stage === 'deciding'
  if (w.kind === 'decide' || held) {
    const again = held && unblockable(room, itemId)
    return (
      <BroughtCard agent={agent} title={title(itemId)} why={[storyOf(room, itemId, name), held ? ended(w.why) : room.rule === 'ask' ? '' : ended(roomWaitingOf(itemId)?.reason ?? w.why)].filter((x) => x !== '').join(' ')}>
        {words === null
          ? <>{again && <Button look="main" disabled={busy} onClick={() => { void act(unblock(engine, room.id, itemId)) }}>Try again</Button>}<Button look={again ? 'soft' : 'main'} onClick={() => go({ level: 'proof', roomId: room.id, itemId })}>See the proof</Button><Button autoFocus={wrote.current} onClick={() => { wrote.current = true; setWords('') }}>Send back</Button>{held && <Button look="quiet" disabled={busy} onClick={() => { void act(drop(engine, room.id, itemId)) }}>Drop it</Button>}</>
          : (
            <form className="room__back" onSubmit={(e) => { e.preventDefault(); void act(sendBack(engine, room.id, itemId, words.trim())).then((ok) => { if (ok) setWords(null) }) }}>
              <label htmlFor={field}>What should change?</label>
              <textarea id={field} rows={3} maxLength={2000} autoFocus value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); setWords(null) } }} />
              <div><Button look="main" type="submit" disabled={busy || words.trim() === ''}>Send it back</Button><Button onClick={() => setWords(null)}>Cancel</Button></div>
            </form>)}
      </BroughtCard>
    )
  }
  // The plan offers the same one, so the two never disagree.
  const again = whoGoesOn(room, itemId, (a) => takesWork(a, (id) => engine.teammates?.some((t) => t.id === id) ?? true))
  const last = handoverState(room.handovers.find((h) => h.itemId === itemId)).findings[0]
  return (
    <BroughtCard agent={agent} title={title(itemId)} asks={false} why={`${ended(w.why)}${w.kind === 'stuck' && last !== undefined ? ` The last time: ${plainly(last, 180)}` : ''}`}>
      {again !== undefined && <Button look="main" disabled={busy} onClick={() => { void act(giveTo(engine, room.id, itemId, again)) }}>{again !== whoHad(room, itemId) ? 'Give it to' : w.kind === 'stuck' ? 'Keep going with' : 'Try again with'} {name(again)}</Button>}
      <Button disabled={busy} onClick={() => onHand(itemId)}>Somebody else…</Button>
      <Button look="quiet" disabled={busy} onClick={() => { void act(drop(engine, room.id, itemId)) }}>Drop it</Button>
    </BroughtCard>
  )
}

/** As a sentence of its own, wherever it was written. */
const ended = (words: string): string => { const w = words.trim(); return `${w.charAt(0).toUpperCase()}${w.slice(1)}${/[.!?…]$/.test(w) ? '' : '.'}` }

/** The first question an agent asks, in its own words. */
function questionIn(input: Record<string, unknown>): string | undefined {
  const all = input['questions']
  const q: unknown = Array.isArray(all) ? (all[0] as { question?: unknown } | undefined)?.question : input['question']
  return typeof q === 'string' && q.trim() !== '' ? q : undefined
}
