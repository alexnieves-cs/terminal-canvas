import { useId, useLayoutEffect, useRef, useState, type JSX } from 'react'
import type { LeadTask } from '@shared/lead'
import { openRoom, reworded, takesWork, whoGoesOn, whoHad } from '@shared/lead'
import { handoverOpen, handoverState, waitingFor, type Room } from '@shared/rooms'
import { Button, Chip, IconButton } from '@renderer/eight'
import { useApprovals, useChatsVersion } from '@renderer/chat/chat-store'
import type { LeadPlanProps, OneEngine } from '../contract'
import { useRooms } from '../use-rooms'
import { Depth, DepthRoom } from '../depth'
import { planForms } from '../depth/forms'
import { folderOf, handOf, type Desk, type Draft } from './desk'
import { deskFor, leadLimit, useDesk } from './desk-for'
import { keyboardIsFree } from './say'
import { unblockable } from '../room/acts'
import { roomFacts } from '../room/facts'
import { going } from '../room/still'
import { asksOf, folderName, money, planStep, sentence, stepOf, type Step } from './words'
import { KeptAnswers } from '../answers/Kept'
import './lead.css'

/**
 * M1132. The plan, on the room's left side. Before it runs it is a draft you can
 * change: every task's title, what it asks for, its check, and whether it is there
 * at all. Once it runs it says, in one line each, what is happening to every task.
 */
export function LeadPlan({ engine, roomId }: LeadPlanProps): JSX.Element | null {
  const desk = deskFor(engine)
  const state = useDesk(desk)
  const rooms = useRooms(engine.rooms)
  // Read below through `roomFacts`: what an agent asks changes nothing in the room itself.
  const open = useApprovals()
  // For `going`: an agent that stops changes nothing in the room either.
  useChatsVersion()
  // Here and not in the button: a change of depth draws the button again.
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set())
  const room = rooms?.find((r) => r.id === roomId)
  if (rooms === null || room === undefined) return null
  const drafts = state.drafts.filter((d) => d.roomId === roomId)
  const teammates = engine.teammates ?? []
  // Until the profiles are read, none of them counts as gone.
  const takes = (agent: string): boolean => takesWork(agent, (id) => engine.teammates?.some((t) => t.id === id) ?? true)
  const titleOf = (id: string): string | undefined => engine.workItems.find((w) => w.id === id)?.title
  const nameOf = (agent: string): string => teammates.find((t) => `t:${t.id}` === agent)?.name || 'An agent'
  // One you have just answered is still in the facts until the agent has heard it.
  const asked = (id: string): boolean => open.some((a) => a.requestId === id)
  const waiting = waitingFor(room, roomFacts(room)).filter((w) => (w.kind === 'request' ? asked(w.requestId) : w.kind === 'question' ? asked(w.questionId) : true))
  const steps = room.plan.map((w) => stepOf(room, w, titleOf(w.itemId) ?? 'A task that is gone', nameOf, titleOf, waiting, (agent) => room.team.some((s) => s.agentId === agent && s.panelId !== undefined && going(s.panelId)))).sort((a, b) => a.rank - b.rank)
  const asks = asksOf(state.asks, roomId), cost = state.costs[roomId]
  const folder = state.folders[roomId] ?? folderOf(room, teammates)
  return (
    <section className="lead-plan" aria-label="Plan">
      <h2 tabIndex={-1}>Plan</h2>
      {drafts.map((d) => <DraftPlan key={d.id} draft={d} room={room} desk={desk} engine={engine} rooms={rooms} />)}
      {asks.map((a) => <p key={`${a.kind}${a.itemId}`} className="lead-plan__ask">{a.say}</p>)}
      {steps.length > 0 && <Running key={roomId} roomId={roomId} steps={steps} act={(s) => <GoOn busy={sending.has(s.work.itemId)} setBusy={(is) => setSending((all) => { const next = new Set(all); if (is) next.add(s.work.itemId); else next.delete(s.work.itemId); return next })} room={room} itemId={s.work.itemId} title={s.title} desk={desk} nameOf={nameOf} takes={takes} />} />}
      {steps.length === 0 && drafts.length === 0 && (
        <div className="lead-plan__none">
          <p>{folder === undefined ? 'Nothing is planned yet. Say below what you want done.' : `Nothing is planned yet. This room works in ${folderName(folder)}.`}</p>
          {folder !== undefined && room.reviewed !== false && <Button look="main" onClick={(e) => { toHeading(e); void desk.ask({ goal: room.goal, folder, roomId }) }}>Plan “{room.name}”</Button>}
        </div>
      )}
      <KeptAnswers engine={engine} roomId={roomId} />
      {cost !== undefined && cost > 0 && <p className="lead-plan__cost">The lead has spent {money(cost)} here</p>}
    </section>
  )
}

/** More tasks than this begin with what is left: the rest would push it out of sight. */
const WHOLE = 6

/** M1238. The plan as it runs, at three depths: how far it is, what is left with what needs you first, every task. */
function Running({ roomId, steps, act }: { roomId: string; steps: readonly Step[]; act: (s: Step) => JSX.Element }): JSX.Element {
  // As it was when you came: a plan that grows while you read it does not fold itself.
  const [start] = useState<'short' | 'full'>(steps.length > WHOLE ? 'short' : 'full')
  // A task that finishes can take the list from one form to another, and the button the keyboard was on goes with it.
  const box = useRef<HTMLDivElement>(null), on = box.current?.contains(document.activeElement) === true ? document.activeElement : null
  const held = on?.closest<HTMLElement>('li')?.dataset.at
  useLayoutEffect(() => {
    if (on === null || on.isConnected || box.current === null) return
    const row = held === undefined ? null : box.current.querySelector<HTMLElement>(`li[data-at="${CSS.escape(held)}"] .z8-btn`)
    ;(row ?? box.current.querySelector<HTMLElement>('.zd__marks') ?? headingOf(box.current))?.focus({ preventScroll: true })
  })
  const list = (some: readonly Step[]): JSX.Element => (
    <ol className="lead-plan__steps">
      {some.map((s) => <li key={s.work.itemId} data-at={s.work.itemId} data-mark={s.mark}><i aria-hidden="true" /><span><b>{s.title}</b><small>{s.line}</small></span>{act(s)}</li>)}
    </ol>
  )
  const f = planForms(steps.map(planStep)), left = f.short.length > 0
  // What comes after the count is about one task, and open, that task says it itself.
  const cut = f.line.indexOf('. '), count = cut < 0 ? f.line : f.line.slice(0, cut), news = cut < 0 ? '' : f.line.slice(cut + 2)
  // One task is one line as it is. With nothing left, what is left would be nothing: then every task is there.
  return <div ref={box}>{steps.length === 1 ? list(steps) : <DepthRoom id={roomId}><Depth id="plan" className="lead-plan__depth" name="The plan" start={start} line={<><b>{count}</b><span><span>{news}</span></span></>} short={list(left ? f.short.map((x) => x.step) : steps)} full={!left || f.more === '' ? undefined : list(steps)} more={left ? f.more : ''} /></DepthRoom>}</div>
}

/** What waits for you, sent on by one press. It names who gets it, in the words of the room's own card. */
function GoOn({ busy, setBusy, room, itemId, title, desk, nameOf, takes }: { busy: boolean; setBusy: (is: boolean) => void; takes: (agent: string) => boolean; room: Room; itemId: string; title: string; desk: Desk; nameOf: (agent: string) => string }): JSX.Element | null {
  const to = whoGoesOn(room, itemId, takes), s = handoverState(room.handovers.find((h) => h.itemId === itemId))
  // Finished, and something is in the way of landing it: there is nobody to give it to.
  const again = s.stage === 'deciding' && s.blocked !== undefined && unblockable(room, itemId)
  if (to === undefined && !again) return null
  const words = to === undefined ? 'Try again' : `${to !== whoHad(room, itemId) ? 'Give it to' : s.stuck ? 'Keep going with' : 'Try again with'} ${nameOf(to)}`
  const says = !busy ? words : to === undefined ? 'Trying again' : 'Stopping the last one first'
  return <Button aria-label={`${says}: ${title}`} aria-disabled={busy} onClick={(e) => {
    if (busy) return
    toHeading(e)
    setBusy(true)
    void (to === undefined ? desk.unblock(room.id, itemId) : desk.goOn(room.id, itemId, to)).finally(() => setBusy(false))
  }}>{says}</Button>
}

function DraftPlan({ draft: d, room, rooms, desk, engine }: { draft: Draft; room: Room; rooms: readonly Room[]; desk: Desk; engine: OneEngine }): JSX.Element {
  const again = <div className="lead-plan__acts"><Button look="main" onClick={(e) => { toHeading(e); desk.again(d.id) }}>Try again</Button><Button onClick={(e) => { toHeading(e); desk.drop(d.id) }}>Discard</Button></div>
  const second = room.goal.trim() === d.goal ? null : <p className="lead-plan__goal">“{d.goal}”</p>
  if (d.state === 'thinking') return <div className="lead-plan__draft" aria-busy="true">{second}<p>Reading what you asked for and how {folderName(d.folder)} is laid out.</p><i /><i /><i /></div>
  if (d.state === 'stopped' || d.plan === undefined) return <div className="lead-plan__draft">{second}<p role="alert">There is no plan yet: {sentence(d.problem ?? 'it did not say why')}</p>{again}</div>
  const plan = d.plan
  const bare = plan.tasks.filter((t) => t.checks.length === 0)
  const underWay = room.plan.some((w) => handoverOpen(handoverState(room.handovers.find((h) => h.itemId === w.itemId))))
  // Asked of the same function that starts it, so what is promised is what happens. A plan with no check yet would be refused, so one is supposed.
  const would = openRoom(rooms, { ...plan, tasks: plan.tasks.map((t) => ({ ...t, checks: ['x'] })) }, { roomId: room.id, draftId: d.id, folder: d.folder, roster: (engine.teammates ?? []).map((t) => handOf(t, d.folder)), limit: leadLimit() })
  const joining = would.ok ? would.value.moves.filter((m) => m.act.kind === 'hire' || m.act.kind === 'lend').length : 0
  const locked = d.starting === true
  const ready = !locked && bare.length === 0 && plan.tasks.length > 0
  const start = async (from: HTMLElement): Promise<void> => {
    if (!ready) return
    const top = headingOf(from)
    if ((await desk.begin(d.id)).ok && keyboardIsFree(from)) top?.focus({ preventScroll: true })
  }
  return (
    <div className="lead-plan__draft">
      {second}
      <p>{sentence(plan.why)}</p>
      <p title={d.folder}>The work is in <b>{folderName(d.folder)}</b>.</p>
      {/* First, because it is why Start does nothing yet. */}
      {bare.length > 0 && <CheckField desk={desk} draftId={d.id} some={bare.length < plan.tasks.length} />}
      <ol className="lead-plan__tasks">{plan.tasks.map((t) => <DraftTask key={t.id} task={t} tasks={plan.tasks} desk={desk} draftId={d.id} locked={locked} />)}</ol>
      {plan.notes.map((n) => <p key={n} className="lead-plan__note">{n}</p>)}
      {underWay && <label className="lead-plan__wait"><input type="checkbox" checked={d.wait} disabled={locked} onChange={(e) => desk.setWait(d.id, e.target.checked)} />Wait for what is under way</label>}
      {would.ok ? would.value.notes.map((n) => <p key={n} className="lead-plan__note">{n}</p>) : plan.tasks.length > 0 && <p className="lead-plan__note" role="alert">{would.reason}</p>}
      {d.problem !== undefined && <p role="alert" className="lead-plan__problem">{d.problem}</p>}
      <div className="lead-plan__acts">
        <Button look="main" aria-disabled={!ready} onClick={(e) => { void start(e.currentTarget) }}>{locked ? 'Starting' : joining === 0 ? 'Start' : `Start with ${joining} ${room.team.length > 0 ? 'more agents' : 'agents'}`.replace('1 more agents', '1 more agent')}</Button>
        <Button aria-disabled={locked} onClick={(e) => { if (locked) return; toHeading(e); desk.drop(d.id) }}>Discard</Button>
      </div>
    </div>
  )
}

/** Where the keyboard goes when what it was on is gone. On nothing at all, Escape would reach nobody. */
const headingOf = (from: HTMLElement): HTMLElement | null => from.closest('.lead-plan')?.querySelector('h2') ?? null
const toHeading = (e: { currentTarget: HTMLElement }): void => headingOf(e.currentTarget)?.focus({ preventScroll: true })

function DraftTask({ task: t, tasks, desk, draftId, locked }: { task: LeadTask; tasks: readonly LeadTask[]; desk: Desk; draftId: string; locked: boolean }): JSX.Element {
  const [open, setOpen] = useState(false)
  // Kept here while it is typed: an empty title would take the task out of the plan in the middle of a word.
  const [title, setTitle] = useState(t.title)
  // What it was called when you began to type: what is left on the way to nothing is not a title.
  const was = useRef(t.title)
  const more = useId()
  const change = (p: Partial<LeadTask>): void => desk.edit(draftId, (plan) => ({ ...plan, tasks: plan.tasks.map((x) => (x.id === t.id ? { ...reworded(x), ...p } : x)) }))
  const after = t.after.flatMap((id) => tasks.find((x) => x.id === id)?.title ?? [])
  return (
    <li>
      <div className="lead-plan__row">
        <textarea aria-label="Task" rows={1} value={title} readOnly={locked} onFocus={() => { was.current = t.title }} maxLength={80} onChange={(e) => { const next = e.target.value.replace(/\n/g, ' '); setTitle(next); if (next.trim() !== '') change({ title: next.trim() }) }} onBlur={() => { if (title.trim() === '') { setTitle(was.current); change({ title: was.current }) } }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur() } }} />
        <IconButton label={`Take “${t.title}” out of the plan`} aria-disabled={locked} onClick={(e) => {
          if (locked) return
          const row = e.currentTarget.closest('li'), next = row?.nextElementSibling ?? row?.previousElementSibling
          ;(next?.querySelector<HTMLElement>('.z8-icon') ?? headingOf(e.currentTarget))?.focus({ preventScroll: true })
          desk.edit(draftId, (plan) => ({ ...plan, tasks: plan.tasks.filter((x) => x.id !== t.id) }))
        }}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></IconButton>
      </div>
      {after.length > 0 && <small>After {after.map((x) => `“${x}”`).join(' and ')}</small>}
      <div className="lead-plan__checks">
        {t.checks.map((c) => <code key={c}>{c}</code>)}
        {t.checks.length === 0 && <Chip mark="need">No check</Chip>}
        <Button look="quiet" aria-expanded={open} aria-controls={more} onClick={() => setOpen(!open)}>{open ? 'Less' : 'What it asks for'}</Button>
      </div>
      <div id={more} hidden={!open}>
        <textarea aria-label={`What “${t.title}” asks for`} rows={5} maxLength={2000} readOnly={locked} value={t.detail} onChange={(e) => change({ detail: e.target.value })} />
        {t.done !== '' && <p className="lead-plan__note">Done when: {t.done}</p>}
      </div>
    </li>
  )
}

/** The reason stands above the fixed buttons. Not `scrollIntoView`: that moves the page around the plan as well. */
function showWhole(el: HTMLElement | null): void {
  const plan = el?.closest('.lead-plan'), acts = plan?.querySelector('.lead-plan__acts')
  if (el && plan && acts) plan.scrollTop += Math.max(0, el.getBoundingClientRect().bottom + 16 - acts.getBoundingClientRect().top)
}

/** Asked for, never made up: a check that proves nothing is worse than none. */
function CheckField({ desk, draftId, some }: { desk: Desk; draftId: string; some: boolean }): JSX.Element {
  const [command, setCommand] = useState('')
  const [why, setWhy] = useState<string>()
  const id = useId()
  return (
    <form className="lead-plan__check" onSubmit={(e) => { e.preventDefault(); const from = e.currentTarget, r = desk.setCheck(draftId, command); setWhy(r.ok ? undefined : r.reason); if (r.ok) headingOf(from)?.focus({ preventScroll: true }) }}>
      <label htmlFor={id}>{some ? 'Some of these have no check.' : 'I found no check in this project.'} Which command fails when the work is wrong?</label>
      <div><input id={id} value={command} placeholder="npm test" spellCheck={false} aria-invalid={why !== undefined} onChange={(e) => { setCommand(e.target.value); setWhy(undefined) }} /><Button type="submit" disabled={command.trim() === ''}>Use it</Button></div>
      {why !== undefined && <p role="alert" ref={showWhole}>{sentence(why)}</p>}
    </form>
  )
}
