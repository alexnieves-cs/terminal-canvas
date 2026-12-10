import { useEffect, useRef, useState } from 'react'
import { useModalFocus } from '@renderer/primitives'
import type { JSX } from 'react'
import { panelState } from '../panels/panel-state'
import type { AgentState } from '@shared/types'
import {
  AGENTS_STEP_LEAD, AGENTS_STEP_TITLE, CUSTOM_COMMAND, FIRST_TASK_HANDOFF, ONBOARDING_FOOTER, ONBOARDING_RAIL,
  STATE_PREVIEW_CAPTION, agentRows, doctorSummary, sessionsPersistence, stepWords,
  type AgentProbe, type OnboardingAnswers, type OnboardingStepId
} from '@shared/onboarding'

/**
 * M440. The first-run card. Toggles record which agents become presets.
 * Copy puts an install command on the clipboard and does not run it.
 * The last step names the existing new-task sheet (`FIRST_TASK_HANDOFF`)
 * and spawns nothing — the sheet is the door that starts work.
 */
export interface OnboardingProps {
  initialStep?: OnboardingStepId
  workspaceName?: string
  probes?: readonly AgentProbe[]
  enabled?: readonly string[]
  tmux?: { path: string | null; timedOut?: boolean }
  onCopy?: (command: string) => void
  onCustom?: () => void
  /**
   * M643. Ask the login shell again (the launcher's own Check again). The
   * card waits for the promise so the button can say it is looking; the new
   * report arrives through `probes`.
   */
  onCheckAgain?: () => Promise<unknown> | void
  /** The last Continue. `answers` is what the person typed and toggled; the caller saves it. */
  onHandoff?: (handoff: typeof FIRST_TASK_HANDOFF, answers: OnboardingAnswers) => void
  /**
   * Leave the card without finishing it. Every step offers it, because a
   * machine with no agent CLI found (or a discovery that never answered)
   * would otherwise hold the agents step shut with nothing to press.
   */
  onSkip?: () => void
}

const PREVIEW: ReadonlyArray<{ agent: AgentState; title: string }> = [
  { agent: 'busy', title: 'Claude Code' },
  { agent: 'wants-you', title: 'Codex CLI' },
  { agent: 'idle', title: 'Plain shell' }
]

/** Enough of a running status for `panelState` to speak. The frame does not start a process; the pid is not a measurement. */
const RUNNING = { kind: 'running' as const, pid: 1, command: 'preview', cwd: '', reattached: false }

export function Onboarding({
  initialStep = 'workspace', workspaceName = '', probes = [], enabled = [], tmux, onCopy, onCustom, onCheckAgain, onHandoff, onSkip
}: OnboardingProps): JSX.Element {
  const [step, setStep] = useState<OnboardingStepId>(initialStep)
  // M600. The card owns the window on first run: Tab stays inside it.
  const rootRef = useRef<HTMLDivElement>(null)
  useModalFocus(rootRef)
  // Untouched, the name follows `workspaceName` — the card mounts before the
  // workspace list has loaded, so a value captured at mount was always '' and
  // the field sat empty (Continue disabled) beside a top bar naming the workspace.
  const [typedName, setName] = useState<string | null>(null)
  const name = typedName ?? workspaceName
  // Untouched, the toggles follow `enabled` — the report can arrive after the
  // card mounts, and a found agent should not sit Off because it was late.
  const [touched, setTouched] = useState<string[] | null>(null)
  const chosen = touched ?? [...enabled]
  const setChosen = (next: (cur: string[]) => string[]): void => setTouched(next(chosen))
  const view = agentRows(probes, chosen)
  const sessions = sessionsPersistence(tmux)
  const index = ONBOARDING_RAIL.findIndex((row) => row.id === step)
  // FR8. Focus goes to the step's heading when the card opens and on every
  // step change: focus left behind the card (39 Tabs to reach it), and a
  // step swapped under Continue was never read out. The heading takes focus
  // without joining the Tab order (tabIndex -1), so Tab goes on from there.
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { titleRef.current?.focus({ preventScroll: true }) }, [step])

  // M643. Which line was just copied, so its button can say so for a moment.
  const [copied, setCopied] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const copy = (id: string, command: string): void => {
    onCopy?.(command)
    const clipboard = navigator.clipboard
    if (clipboard !== undefined) void clipboard.writeText(command)
    setCopied(id)
    window.setTimeout(() => setCopied((cur) => cur === id ? null : cur), 1600)
  }
  const checkAgain = (): void => {
    if (checking || onCheckAgain === undefined) return
    setChecking(true)
    void Promise.resolve(onCheckAgain()).catch(() => {}).finally(() => setChecking(false))
  }
  const doctor = doctorSummary(view.rows)

  const advance = (): void => {
    if (step === 'task') {
      onHandoff?.(FIRST_TASK_HANDOFF, { workspaceName: name.trim(), enabled: view.rows.filter((row) => row.enabled).map((row) => row.id) })
      return
    }
    const next = ONBOARDING_RAIL[index + 1]
    if (next !== undefined) setStep(next.id)
  }

  const canAdvance = step === 'workspace' ? name.trim() !== '' : step === 'agents' ? view.canContinue : true

  return (
    <div ref={rootRef} className="rd-onboard" data-rd-onboarding="" data-step={step} role="dialog" aria-modal="true" aria-label="Set up Terminal Canvas">
      <div className="rd-onboard__card">
        <div className="rd-onboard__main">
          <div className="rd-onboard__brand">
            <span className="rd-splash__grid" aria-hidden="true" />
            <span>Terminal Canvas</span>
          </div>
          <div className="rd-onboard__body">
            <ol className="rd-onboard__rail">
              {ONBOARDING_RAIL.map((row, i) => (
                <li key={row.id} data-rail={row.id} data-current={row.id === step ? 'true' : 'false'} aria-current={row.id === step ? 'step' : undefined} data-done={i < index ? 'true' : 'false'}>
                  <span className="rd-onboard__rail-index">{i + 1}</span>
                  {row.label}
                </li>
              ))}
            </ol>
            <div className="rd-onboard__step">
              <p className="rd-onboard__count">{stepWords(step)}</p>
              {step === 'workspace' && (
                <>
                  <h1 ref={titleRef} tabIndex={-1} className="rd-onboard__title">Name the workspace</h1>
                  <label className="rd-onboard__field">
                    <span>Workspace</span>
                    <input data-edit-owner="" value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                </>
              )}
              {step === 'agents' && (
                <>
                  <h1 ref={titleRef} tabIndex={-1} className="rd-onboard__title">{AGENTS_STEP_TITLE}</h1>
                  <p className="rd-onboard__lead">{AGENTS_STEP_LEAD}</p>
                  <ul className="rd-onboard__rows">
                    {view.rows.map((row) => (
                      <li key={row.id} data-agent={row.id} data-phase={row.phase} data-sign-in={row.signIn}>
                        <div className="rd-onboard__row-main">
                          <div>
                            <span className="rd-onboard__agent">{row.label}</span>
                            <span className="rd-onboard__status" data-doctor-status={row.fix === undefined ? 'ok' : row.fix.kind}>{row.status}</span>
                            {row.path !== undefined && <span className="rd-onboard__where"><span className="rd-onboard__mono">{row.path}{row.version !== undefined ? ` · ${row.version}` : ''}</span>{row.version === undefined && <span className="rd-onboard__unknown"> · version unknown</span>}</span>}
                          </div>
                          {row.phase === 'found' && (
                            <button type="button" aria-pressed={row.enabled} aria-label={`${row.label}, ${row.enabled ? 'on' : 'off'}`} onClick={() => setChosen((cur) => cur.includes(row.id) ? cur.filter((id) => id !== row.id) : [...cur, row.id])}>
                              {row.enabled ? 'On' : 'Off'}
                            </button>
                          )}
                        </div>
                        {/* M643. The doctor's line: what to do and the exact text to
                            paste, in view rather than behind a button. Copy puts
                            it on the clipboard; nothing here runs it. */}
                        {row.fix !== undefined && (
                          <div className="rd-onboard__fix" data-doctor-fix={row.fix.kind}>
                            <span className="rd-onboard__fix-words">{row.fix.sentence}</span>
                            <span className="rd-onboard__fix-line">
                              <code>{row.fix.command}</code>
                              <button type="button" {...(row.fix.kind === 'install' ? { 'data-copy-install': row.id } : { 'data-copy-sign-in': row.id })} aria-label={`${copied === row.id ? 'Copied' : 'Copy'} the ${row.label} ${row.fix.kind === 'install' ? 'install' : 'sign-in'} line`} onClick={() => copy(row.id, row.fix?.command ?? '')}>{copied === row.id ? 'Copied' : 'Copy'}</button>
                            </span>
                          </div>
                        )}
                      </li>
                    ))}
                    <li data-agent={view.shell.id} data-locked="true">
                      <div>
                        <span className="rd-onboard__agent">{view.shell.label}</span>
                        <span className="rd-onboard__status">{view.shell.status}</span>
                      </div>
                    </li>
                  </ul>
                  <p className="rd-onboard__doctor" data-doctor={doctor.tone} role="status">{doctor.sentence}</p>
                  <div className="rd-onboard__tools">
                    {onCheckAgain !== undefined && <button type="button" className="rd-onboard__custom" data-doctor-check-again disabled={checking} title="Ask your login shell again, after installing or signing in" onClick={checkAgain}>{checking ? 'Checking…' : 'Check again'}</button>}
                    <button type="button" className="rd-onboard__custom" onClick={() => onCustom?.()}>{CUSTOM_COMMAND.label}</button>
                  </div>
                  <p className="rd-onboard__ready" data-ready={view.ready}>{view.label}</p>
                </>
              )}
              {step === 'sessions' && (
                <>
                  <h1 ref={titleRef} tabIndex={-1} className="rd-onboard__title">Sessions</h1>
                  <p className="rd-onboard__lead" data-persist={sessions.persist ? 'true' : 'false'} data-known={sessions.known ? 'true' : 'false'}>{sessions.sentence}</p>
                </>
              )}
              {step === 'task' && (
                <>
                  <h1 ref={titleRef} tabIndex={-1} className="rd-onboard__title">First task</h1>
                  {/* The handoff rides the sentence as data, never as visible text: the
                      sheet's id under the sentence read as stray text (FR1's walk). */}
                  <p className="rd-onboard__lead" data-handoff={FIRST_TASK_HANDOFF.sheet} data-spawns={FIRST_TASK_HANDOFF.spawns ? 'true' : 'false'}>Start a task opens the new-task sheet. Describe the work there. Nothing starts until you send it.</p>
                </>
              )}
            </div>
          </div>
          <footer className="rd-onboard__foot">
            <p>{ONBOARDING_FOOTER}</p>
            <div className="rd-onboard__actions">
              {onSkip !== undefined && <button type="button" className="rd-onboard__skip" data-onboard-skip="" onClick={onSkip}>Skip setup</button>}
              <button type="button" className="rd-onboard__continue" disabled={!canAdvance} onClick={advance}>{step === 'task' ? 'Start a task' : 'Continue'}</button>
            </div>
          </footer>
        </div>
        <aside className="rd-onboard__preview" aria-label="State colours">
          {PREVIEW.map((frame) => {
            const state = panelState({ kind: 'terminal', status: RUNNING, dormant: false }, frame.agent)
            return (
              <article key={frame.title} className="rd-onboard__frame" data-tone={state.tone}>
                <span className="rd-onboard__frame-kicker">{frame.title}</span>
                <span className="rd-onboard__frame-word">{state.word}</span>
              </article>
            )
          })}
          <p className="rd-onboard__caption">{STATE_PREVIEW_CAPTION}</p>
        </aside>
      </div>
    </div>
  )
}
