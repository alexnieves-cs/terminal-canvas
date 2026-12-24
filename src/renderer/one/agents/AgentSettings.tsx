import { useCallback, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@renderer/eight'
import { useLab } from '@renderer/labs/useLabs'
import { BACKEND_IDS, BACKENDS, backendOffered } from '@shared/agent-backends'
import { engineProblem, factsOf } from '@shared/agent-choice'
import { engineName } from '@shared/agent-support'
import { Line } from '../settings/parts'
import type { SectionProps } from '../settings/sections'
import { PlanLines, Problem } from './Engine'
import { useEngines } from './engines'
import { Profile } from './Profile'
import { engineWords } from './words'

/**
 * Each program with what is in its way and how much of its plan is used, then the agents by name. A profile opened
 * here lies over the settings and goes with them: closing it comes back to this list, and going to a screen closes both.
 */
export function AgentSettings({ engine, go }: SectionProps): JSX.Element {
  // Beside the settings sheet and not in it, or it would scroll with the list.
  const [open, setOpen] = useState<{ id: string; over: Element } | null>(null)
  const close = useCallback(() => setOpen(null), [])
  const engines = useEngines(), optIn = useLab('agents'), facts = engines.facts ?? [], now = Date.now()
  // Two rows can share a program, its sign-in and its plan. The first says it for both.
  const offered = BACKEND_IDS.filter((b) => backendOffered(b, optIn)), rows = offered.filter((b, i) => offered.findIndex((o) => BACKENDS[o].binary === BACKENDS[b].binary) === i)
  return (
    <>
      {rows.map((b) => {
        const problem = engineProblem(facts, b, optIn), f = factsOf(facts, b)
        return (
          <Line key={b} title={engineName(b)} words={f?.version === undefined ? undefined : `Version ${f.version}`}>
            <div className="one-agent__program">{problem !== null && <Problem is={problem} engines={engines} />}{(problem === null || problem.maybe === true) && <PlanLines facts={f} backend={b} engines={engines} now={now} />}</div>
          </Line>
        )
      })}
      {(engine.teammates ?? []).map((t) => (
        <Line key={t.id} title={t.name} words={engineWords(t.engine, facts)}><Button onClick={(e) => { const over = e.currentTarget.closest('.one'); if (over !== null) setOpen({ id: `t:${t.id}`, over }) }} aria-label={`Open ${t.name}`}>Open</Button></Line>
      ))}
      {open !== null && createPortal(<Profile key={open.id} id={open.id} engine={engine} go={go} onClose={close} />, open.over)}
    </>
  )
}
