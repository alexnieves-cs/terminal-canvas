import { useId, useState, type JSX } from 'react'
import { Button, Switch } from '@renderer/eight'
import { useLab } from '@renderer/labs/useLabs'
import { BACKEND_IDS, BACKENDS, backendOf, backendOffered, type AgentBackend } from '@shared/agent-backends'
import { engineProblem, factsOf, type EngineProblem } from '@shared/agent-choice'
import { changeEngine, undoEngine, type Changed } from '@shared/agent-engine'
import { engineName } from '@shared/agent-support'
import { NEAR, noStands, type EngineFacts, type EngineModel } from '@shared/plan-use'
import type { PersistedTeammate } from '@shared/teammates'
import type { OneEngine } from '../contract'
import type { Engines } from './engines'
import { choseWords, engineWords, opensWords, percent, stillWords, when, windowWords } from './words'

const Again = ({ engines }: { engines: Engines }): JSX.Element => <Button look="quiet" disabled={engines.asking} onClick={engines.again}>{engines.asking ? 'Asking…' : 'Ask again'}</Button>

/** What is in the way, and the line that mends it. */
export function Problem({ is, engines }: { is: EngineProblem; engines: Engines }): JSX.Element {
  return (
    <div className="one-agent__problem" data-maybe={is.maybe || undefined}>
      <p><b>{is.why}.</b> {is.maybe === true ? 'If you are signed in another way, it will work all the same. If not: ' : ''}{is.fix}{is.line === undefined ? '.' : ':'}</p>
      {is.line !== undefined && <code>{is.line}</code>}
      <p>{is.then === undefined ? '' : `${is.then}. `}<Again engines={engines} /></p>
    </div>
  )
}

/** How much of the plan is used, as the service said it and when; or that it does not say. */
export function PlanLines({ facts, backend, engines, now }: { facts: EngineFacts | undefined; backend: AgentBackend; engines: Engines; now: number }): JSX.Element {
  if (facts === undefined) return engines.asking ? <p>Asking {engineName(backend)}…</p> : <p>{engines.problem ?? `${engineName(backend)} could not be asked here.`} <Again engines={engines} /></p>
  if (facts.plan.kind === 'silent') return <p>{facts.plan.why}. <Again engines={engines} /></p>
  const { plan } = facts
  return (
    <>
      <ul className="one-agent__windows">
        {plan.windows.map((w) => w.resetsAt !== undefined && w.resetsAt <= now ? <li key={windowWords(w)}><span><b>{windowWords(w)}</b><span>{opensWords(w, now)}</span></span></li> : (
          <li key={windowWords(w)} data-near={w.used >= NEAR || undefined}>
            <span><b>{windowWords(w)}</b><span>{percent(w.used)} used</span></span>
            <span className="one-agent__bar" role="meter" aria-label={windowWords(w)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(w.used * 100))}><i style={{ width: `${Math.min(100, w.used * 100)}%` }} /></span>
            <small>{[opensWords(w, now), w.at === undefined ? '' : `Said ${when(w.at, now)}`].filter((x) => x !== '').join('. ')}</small>
          </li>
        ))}
      </ul>
      {/* A no is kept until the next word, so one that is over still stands here. */}
      {plan.stopped === true && (!noStands(plan, now)
        ? <p>{engineName(backend)} took no more then{plan.opensAt === undefined ? ', and did not say until when' : `. It has opened again since, ${when(plan.opensAt, now)}`}.</p>
        : <p><b>{engineName(backend)} says it takes no more for now.</b>{plan.opensAt === undefined ? '' : ` It opens again ${when(plan.opensAt, now)}.`}</p>)}
      <p className="one-agent__from">{engineName(backend)} said so {when(plan.at, now)}. <Again engines={engines} /></p>
    </>
  )
}

interface PickProps { mate: PersistedTeammate; engines: Engines; onUse: (to: { backend: AgentBackend; model?: string }, fixed: boolean) => void; onCancel: () => void; busy: boolean }

/** Another program or model. Nothing changes before "Use it". */
function Pick({ mate, engines, onUse, onCancel, busy }: PickProps): JSX.Element {
  const optIn = useLab('agents'), group = useId(), facts = engines.facts ?? []
  const [all, setAll] = useState(false)
  const [backend, setBackend] = useState<AgentBackend>(backendOf(mate.engine ?? {}))
  const [model, setModel] = useState<string | undefined>(mate.engine?.model)
  const [fixed, setFixed] = useState(mate.engine?.fixed === true)
  const f = factsOf(facts, backend), problem = engineProblem(facts, backend, optIn)
  const models = f?.models.kind === 'list' ? f.models.models : []
  // One that was chosen and is no longer on the list is still what it is on.
  const gone = model !== undefined && !models.some((m) => m.value === model) ? model : undefined
  const own = models.find((m) => m.standard)
  // What the program itself keeps back. The one it is on is never hidden.
  const back = (m: EngineModel): boolean => m.older === true && m.value !== model && !all, hidden = models.filter(back).length
  return (
    <div className="one-agent__pick">
      <div className="one-agent__sides">
      <fieldset>
        <legend>Program</legend>
        <div className="one-agent__programs">
          {BACKEND_IDS.filter((b) => backendOffered(b, optIn) || b === backend).map((b) => {
            const wrong = engineProblem(facts, b, optIn)
            return (
              <label key={b}>
                <input type="radio" name={`${group}p`} checked={b === backend} onChange={() => { setBackend(b); setModel(b === backendOf(mate.engine ?? {}) ? mate.engine?.model : undefined) }} />
                <span><b>{engineName(b)}</b><small>{wrong !== null ? wrong.why : factsOf(facts, b) === undefined ? 'Not asked yet' : 'Ready'}</small></span>
              </label>
            )
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend>Model</legend>
        {!BACKENDS[backend].takesModel || (f?.models.kind === 'none' && gone === undefined)
          ? <p>{f?.models.kind === 'none' ? f.models.why : `${engineName(backend)} chooses its own model`}.</p>
          : (
            <div className="one-agent__models">
              <label>
                <input type="radio" name={`${group}m`} checked={model === undefined} onChange={() => setModel(undefined)} />
                <span><b>Its own choice</b><small>{own === undefined ? 'Whatever the program is set to' : `${own.name} today`}</small></span>
              </label>
              {gone !== undefined && <label><input type="radio" name={`${group}m`} checked readOnly /><span><b>{gone}</b><small>Not on the program’s list now</small></span></label>}
              {models.filter((m) => !back(m)).map((m) => (
                <label key={m.value}>
                  <input type="radio" name={`${group}m`} checked={model === m.value} onChange={() => setModel(m.value)} />
                  <span><b>{m.name}</b><small>{m.says}</small></span>
                </label>
              ))}
              {hidden > 0 && <Button look="quiet" onClick={() => setAll(true)}>{hidden === 1 ? '1 more model' : `${hidden} more models`}</Button>}
            </div>
          )}
      </fieldset>
      </div>
      {problem !== null && <Problem is={problem} engines={engines} />}
      <div className="one-agent__fix">
        <div><b id={`${group}f`}>For good</b><small id={`${group}w`}>The lead then never changes it.</small></div>
        <Switch on={fixed} onChange={setFixed} aria-labelledby={`${group}f`} aria-describedby={`${group}w`} />
      </div>
      <div className="one-agent__acts">
        <Button onClick={onCancel}>Cancel</Button>
        <Button look="main" disabled={busy} onClick={() => onUse({ backend, ...(model === undefined ? {} : { model }) }, fixed)}>Use it</Button>
      </div>
    </div>
  )
}

export interface RunsOnProps {
  engine: OneEngine
  mate: PersistedTeammate
  engines: Engines
  /** The conversation it has work in now: what that began with stays. */
  inHand?: { backend?: AgentBackend; startedAt?: number }
}

/** What it runs on, who chose that and why, and the way to change it. */
export function RunsOn({ engine, mate, engines, inHand }: RunsOnProps): JSX.Element {
  const optIn = useLab('agents'), now = Date.now(), facts = engines.facts ?? []
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const backend = backendOf(mate.engine ?? {}), problem = engineProblem(facts, backend, optIn), before = mate.engine?.before
  // Made on the agent as it is kept now: this was drawn a while ago, and saving that whole would take back whatever else has changed since.
  const save = async (change: (m: PersistedTeammate) => Changed): Promise<void> => {
    setBusy(true)
    setRefused(null)
    try {
      const kept = (await window.canvas.teammate.list()).find((t) => t.id === mate.id)
      const changed: Changed = kept === undefined ? { ok: false, reason: `${mate.name} is no longer there` } : change(kept)
      if (!changed.ok) { setRefused(changed.reason); return }
      await window.canvas.teammate.save(changed.teammate)
      await engine.reloadTeammates()
      setOpen(false)
    } catch (e) { setRefused(`That was not saved: ${e instanceof Error ? e.message : String(e)}`) } finally { setBusy(false) }
  }
  const still = stillWords(inHand, mate.engine, mate.engine?.at, inHand?.startedAt)
  return (
    <>
      <div className="one-agent__on">
        <div>
          <p className="one-agent__engine">{engineWords(mate.engine, facts)}</p>
          <p>{choseWords(mate.engine, now)}</p>
          {still !== undefined && <p role="status"><b>{still}</b></p>}
        </div>
        {!open && <Button onClick={() => { setRefused(null); setOpen(true) }}>Change</Button>}
      </div>
      {!open && before !== undefined && (
        <p className="one-agent__was">Before: {before.backend === undefined && before.model === undefined ? 'nothing chosen' : engineWords(before, facts)}. <Button look="quiet" disabled={busy} onClick={() => void save((m) => undoEngine(m, Date.now()))}>Undo</Button></p>
      )}
      {!open && problem !== null && <Problem is={problem} engines={engines} />}
      {open && <Pick mate={mate} engines={engines} busy={busy} onCancel={() => setOpen(false)} onUse={(to, fixed) => void save((m) => changeEngine(m, to, { by: 'you', at: Date.now(), ...(fixed ? { fixed: true as const } : {}) }))} />}
      {refused !== null && <p className="one-agent__refused" role="alert">{refused}</p>}
    </>
  )
}
