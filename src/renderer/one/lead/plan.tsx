import { useId, useState, type JSX } from 'react'
import type { LeadTask } from '@shared/lead'
import { openRoom } from '@shared/lead'
import { handoverOpen, handoverState, type Room } from '@shared/rooms'
import { Button, Chip, IconButton } from '@renderer/eight'
import type { LeadPlanProps, OneEngine } from '../contract'
import { useRooms } from '../use-rooms'
import { folderOf, handOf, type Desk, type Draft } from './desk'
import { deskFor, leadLimit, useDesk } from './desk-for'
import { asksOf, folderName, money, sentence, stepOf } from './words'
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
  const room = rooms?.find((r) => r.id === roomId)
  if (rooms === null || room === undefined) return null
  const drafts = state.drafts.filter((d) => d.roomId === roomId)
  const teammates = engine.teammates ?? []
  const titleOf = (id: string): string | undefined => engine.workItems.find((w) => w.id === id)?.title
  const nameOf = (agent: string): string => teammates.find((t) => `t:${t.id}` === agent)?.name || 'An agent'
  const steps = room.plan.map((w) => stepOf(room, w, titleOf(w.itemId) ?? 'A task that is gone', nameOf, titleOf)).sort((a, b) => a.rank - b.rank)
  const asks = asksOf(state.asks, roomId), cost = state.costs[roomId]
  const folder = folderOf(room, teammates) ?? state.folder
  return (
    <section className="lead-plan" aria-label="Plan">
      <h2>Plan</h2>
      {drafts.map((d) => <DraftPlan key={d.id} draft={d} room={room} desk={desk} engine={engine} rooms={rooms} />)}
      {asks.map((a) => <p key={`${a.kind}${a.itemId}`} className="lead-plan__ask">{a.say}</p>)}
      {steps.length > 0 && (
        <ol className="lead-plan__steps">
          {steps.map((s) => <li key={s.work.itemId} data-mark={s.mark}><i aria-hidden="true" /><span><b>{s.title}</b><small>{s.line}</small></span></li>)}
        </ol>
      )}
      {steps.length === 0 && drafts.length === 0 && (
        <div className="lead-plan__none">
          <p>Nothing is planned yet.</p>
          {folder !== undefined && room.reviewed !== false && <Button look="main" onClick={() => { void desk.ask({ goal: room.goal, folder, roomId }) }}>Plan “{room.name}”</Button>}
        </div>
      )}
      {cost !== undefined && cost > 0 && <p className="lead-plan__cost">The lead has spent {money(cost)} here</p>}
    </section>
  )
}

function DraftPlan({ draft: d, room, rooms, desk, engine }: { draft: Draft; room: Room; rooms: readonly Room[]; desk: Desk; engine: OneEngine }): JSX.Element {
  const [busy, setBusy] = useState(false)
  const again = <div className="lead-plan__acts"><Button look="main" onClick={() => desk.again(d.id)}>Try again</Button><Button onClick={() => desk.drop(d.id)}>Discard</Button></div>
  const second = room.goal.trim() === d.goal ? null : <p className="lead-plan__goal">“{d.goal}”</p>
  if (d.state === 'thinking') return <div className="lead-plan__draft" aria-busy="true">{second}<p>Reading what you asked for and how {folderName(d.folder)} is laid out.</p><i /><i /><i /></div>
  if (d.state === 'stopped' || d.plan === undefined) return <div className="lead-plan__draft">{second}<p role="alert">There is no plan yet: {sentence(d.problem ?? 'it did not say why')}</p>{again}</div>
  const plan = d.plan
  const bare = plan.tasks.filter((t) => t.checks.length === 0)
  const underWay = room.plan.some((w) => handoverOpen(handoverState(room.handovers.find((h) => h.itemId === w.itemId))))
  // Asked of the same function that starts it, so what is promised is what happens. A plan with no check yet would be refused, so one is supposed.
  const would = openRoom(rooms, { ...plan, tasks: plan.tasks.map((t) => ({ ...t, checks: ['x'] })) }, { roomId: room.id, draftId: d.id, folder: d.folder, roster: (engine.teammates ?? []).map((t) => handOf(t, d.folder)), limit: leadLimit() })
  const joining = would.ok ? would.value.moves.filter((m) => m.act.kind === 'hire' || m.act.kind === 'lend').length : 0
  const start = async (): Promise<void> => { setBusy(true); try { await desk.begin(d.id) } finally { setBusy(false) } }
  return (
    <div className="lead-plan__draft">
      {second}
      <p>{sentence(plan.why)}</p>
      <ol className="lead-plan__tasks">{plan.tasks.map((t) => <DraftTask key={t.id} task={t} tasks={plan.tasks} desk={desk} draftId={d.id} />)}</ol>
      {plan.notes.map((n) => <p key={n} className="lead-plan__note">{n}</p>)}
      {bare.length > 0 && <CheckField desk={desk} draftId={d.id} />}
      {underWay && <label className="lead-plan__wait"><input type="checkbox" checked={d.wait} onChange={(e) => desk.setWait(d.id, e.target.checked)} />Wait for what is under way</label>}
      {would.ok ? would.value.notes.map((n) => <p key={n} className="lead-plan__note">{n}</p>) : plan.tasks.length > 0 && <p className="lead-plan__note" role="alert">{would.reason}</p>}
      {d.problem !== undefined && <p role="alert" className="lead-plan__problem">{d.problem}</p>}
      <div className="lead-plan__acts">
        <Button look="main" disabled={busy || bare.length > 0 || plan.tasks.length === 0} onClick={() => { void start() }}>{joining === 0 ? 'Start' : `Start with ${joining} ${room.team.length > 0 ? 'more agents' : 'agents'}`.replace('1 more agents', '1 more agent')}</Button>
        <Button onClick={() => desk.drop(d.id)}>Discard</Button>
      </div>
    </div>
  )
}

function DraftTask({ task: t, tasks, desk, draftId }: { task: LeadTask; tasks: readonly LeadTask[]; desk: Desk; draftId: string }): JSX.Element {
  const [open, setOpen] = useState(false)
  // Kept here while it is typed: an empty title would take the task out of the plan in the middle of a word.
  const [title, setTitle] = useState(t.title)
  const more = useId()
  const change = (p: Partial<LeadTask>): void => desk.edit(draftId, (plan) => ({ ...plan, tasks: plan.tasks.map((x) => (x.id === t.id ? { ...x, ...p } : x)) }))
  const after = t.after.flatMap((id) => tasks.find((x) => x.id === id)?.title ?? [])
  return (
    <li>
      <div className="lead-plan__row">
        <textarea aria-label="Task" rows={1} value={title} maxLength={80} onChange={(e) => { const next = e.target.value.replace(/\n/g, ' '); setTitle(next); if (next.trim() !== '') change({ title: next.trim() }) }} onBlur={() => { if (title.trim() === '') setTitle(t.title) }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur() } }} />
        <IconButton label={`Take “${t.title}” out of the plan`} onClick={() => desk.edit(draftId, (plan) => ({ ...plan, tasks: plan.tasks.filter((x) => x.id !== t.id) }))}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></IconButton>
      </div>
      {after.length > 0 && <small>After {after.map((x) => `“${x}”`).join(' and ')}</small>}
      <div className="lead-plan__checks">
        {t.checks.map((c) => <code key={c}>{c}</code>)}
        {t.checks.length === 0 && <Chip mark="need">No check</Chip>}
        <Button look="quiet" aria-expanded={open} aria-controls={more} onClick={() => setOpen(!open)}>{open ? 'Less' : 'What it asks for'}</Button>
      </div>
      <div id={more} hidden={!open}>
        <textarea aria-label={`What “${t.title}” asks for`} rows={5} maxLength={2000} value={t.detail} onChange={(e) => change({ detail: e.target.value })} />
        {t.done !== '' && <p className="lead-plan__note">Done when: {t.done}</p>}
      </div>
    </li>
  )
}

/** Asked for, never made up: a check that proves nothing is worse than none. */
function CheckField({ desk, draftId }: { desk: Desk; draftId: string }): JSX.Element {
  const [command, setCommand] = useState('')
  const [why, setWhy] = useState<string>()
  const id = useId()
  return (
    <form className="lead-plan__check" onSubmit={(e) => { e.preventDefault(); const r = desk.setCheck(draftId, command); setWhy(r.ok ? undefined : r.reason) }}>
      <label htmlFor={id}>I found no check in this project. Which command fails when the work is wrong?</label>
      <div><input id={id} value={command} placeholder="npm test" spellCheck={false} aria-invalid={why !== undefined} onChange={(e) => { setCommand(e.target.value); setWhy(undefined) }} /><Button type="submit" disabled={command.trim() === ''}>Use it</Button></div>
      {why !== undefined && <p role="alert">{sentence(why)}</p>}
    </form>
  )
}
