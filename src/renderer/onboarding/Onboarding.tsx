import { UPDATE_ASK } from '@shared/update-notice'
import { PICKUP_WORDS, type PickUp, type PickUpSpawn } from '@shared/pickup'
import { PRACTICE } from '@shared/practice'
import { useEffect, useRef, useState } from 'react'
import { useModalFocus } from '@renderer/primitives'
import type { JSX } from 'react'
import { panelState } from '../panels/panel-state'
import type { AgentState } from '@shared/types'
import {
  AGENTS_STEP_LEAD, AGENTS_STEP_TITLE, CUSTOM_COMMAND, FIRST_TASK_HANDOFF, ONBOARDING_FOOTER, ONBOARDING_RAIL,
  STATE_PREVIEW_CAPTION, agentRows, doctorSummary, sessionsPersistence, stepWords,
  type AgentFix, type AgentProbe, type OnboardingAnswers, type OnboardingStepId
} from '@shared/onboarding'
import { SAMPLE_OFFER } from '@shared/sample-canvas'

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
  /**
   * M832 (FR2). Open a terminal panel on a CLI's own sign-in. The caller
   * spawns it through the canvas's one spawn door; the card spawns nothing.
   */
  onSignIn?: (open: NonNullable<AgentFix['open']>) => void
  /**
   * M833 (FR3). Close setup and open the sample canvas. Offered only when
   * every agent row answered "not installed".
   */
  onSample?: () => void
  /**
   * M883 (IN3). Whether the app checks for a new version when it opens (the
   * `update.checkOnLaunch` setting), asked once here; the caller writes the
   * setting on each toggle. Without `onCheckUpdates` the question is not shown.
   */
  checkUpdates?: boolean
  onCheckUpdates?: (on: boolean) => void
  /**
   * M856 (WF6). What is already running (pickup.ts), offered once on the
   * Sessions step. `onPickUp` spawns through the caller's one spawn door;
   * `tmux` says the tmux sessions were placed, so their offer is spent.
   */
  pickUp?: PickUp | null
  /**
   * M836 (FR4). Use a practice repository instead: the caller makes it (main,
   * a temp folder) and closes setup into the new-task sheet filled in. The
   * card makes nothing. Same answers as the last Continue.
   */
  onPractice?: (answers: OnboardingAnswers) => void
  onPickUp?: (spawns: PickUpSpawn[], tmux: boolean) => void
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
  initialStep = 'workspace', workspaceName = '', probes = [], enabled = [], tmux, onCopy, onCustom, onCheckAgain, onSignIn, onSample, checkUpdates = true, onCheckUpdates, pickUp = null, onPickUp, onPractice, onHandoff, onSkip
}: OnboardingProps): JSX.Element {
  const [step, setStep] = useState<OnboardingStepId>(initialStep)
  const [updates, setUpdates] = useState(checkUpdates)
  // M856. What was picked up already, so each offer is pressed once.
  const [placed, setPlaced] = useState<ReadonlySet<string>>(() => new Set())
  // M832. Which agent is signing in, in a panel the card stepped aside for.
  // The card stays MOUNTED as a slim bar so its step, name and toggles are
  // still there when the person comes back.
  const [away, setAway] = useState<string | null>(null)
  // M600. The card owns the window on first run: Tab stays inside it.
  // Not while it is away: the sign-in panel needs the keyboard.
  const rootRef = useRef<HTMLDivElement>(null)
  useModalFocus(rootRef, away === null)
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
  const fixIt = (row: { id: string; label: string; fix?: AgentFix }): void => {
    const fix = row.fix
    if (fix === undefined) return
    if (fix.open !== undefined && onSignIn !== undefined) {
      onSignIn(fix.open)
      setAway(row.label)
      return
    }
    copy(row.id, fix.command)
  }

  const advance = (): void => {
    if (step === 'task') {
      onHandoff?.(FIRST_TASK_HANDOFF, { workspaceName: name.trim(), enabled: view.rows.filter((row) => row.enabled).map((row) => row.id) })
      return
    }
    const next = ONBOARDING_RAIL[index + 1]
    if (next !== undefined) setStep(next.id)
  }

  const canAdvance = step === 'workspace' ? name.trim() !== '' : step === 'agents' ? view.canContinue : true

  if (away !== null) {
    return (
      <div ref={rootRef} className="rd-onboard-away" data-rd-onboarding="" data-step={step} data-onboard-away="" role="region" aria-label="Setup is waiting for a sign-in">
        <p>Signing in to {away} in the panel on the canvas. Finish there, then come back to setup.</p>
        <button type="button" className="rd-onboard__custom" data-onboard-back="" onClick={() => { setAway(null); checkAgain() }}>Back to setup</button>
      </div>
    )
  }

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
                              {/* M832. The next step as a button named for its agent:
                                  Sign in opens the CLI's own sign-in in a panel
                                  (when the caller can spawn one), anything else
                                  copies the line. One Check again, under the
                                  list: one per row read as noise (the critic). */}
                              <button type="button" aria-label={row.fix.open !== undefined && onSignIn === undefined ? `Copy the ${row.label} sign-in line` : row.fix.name}
                                {...(row.fix.open !== undefined && onSignIn !== undefined ? { 'data-sign-in-open': row.id } : row.fix.kind === 'install' ? { 'data-copy-install': row.id } : { 'data-copy-sign-in': row.id })}
                                onClick={() => fixIt(row)}>
                                {copied === row.id ? 'Copied' : row.fix.open !== undefined && onSignIn === undefined ? 'Copy sign-in line' : row.fix.button}
                              </button>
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
                  {/* M833. Nothing installed still works: never beside a found
                      agent, and never while discovery has not answered. */}
                  {onSample !== undefined && view.rows.length > 0 && view.rows.every((row) => row.phase === 'missing') && (
                    <div className="rd-onboard__sample">
                      <p>{SAMPLE_OFFER.sentence}</p>
                      <button type="button" className="rd-onboard__custom" data-onboard-sample="" title="Two scripted agents and a real shell, labelled as a sample" onClick={onSample}>{SAMPLE_OFFER.button}</button>
                    </div>
                  )}
                  <p className="rd-onboard__ready" data-ready={view.ready}>{view.label}</p>
                </>
              )}
              {step === 'sessions' && (
                <>
                  <h1 ref={titleRef} tabIndex={-1} className="rd-onboard__title">Sessions</h1>
                  <p className="rd-onboard__lead" data-persist={sessions.persist ? 'true' : 'false'} data-known={sessions.known ? 'true' : 'false'}>{sessions.sentence}</p>
                  {pickUp !== null && onPickUp !== undefined && (
                    <section className="rd-onboard__pickup" data-pickup="" aria-label={PICKUP_WORDS.title}>
                      <p className="rd-onboard__pickup-title">{PICKUP_WORDS.title}</p>
                      {pickUp.tmux !== null && !placed.has('tmux') && (
                        <p className="rd-onboard__pickup-row">
                          <span>{pickUp.tmux.sentence}</span>
                          <button type="button" className="rd-onboard__custom" data-pickup-tmux="" title="Attach each one in a panel; closing a panel detaches and the session keeps running"
                            onClick={() => { onPickUp(pickUp.tmux!.spawns, true); setPlaced((p) => new Set(p).add('tmux')) }}>{PICKUP_WORDS.tmuxButton}</button>
                        </p>
                      )}
                      {pickUp.claude.filter((row) => !placed.has(row.spawn.cwd)).map((row) => (
                        <p key={row.spawn.cwd} className="rd-onboard__pickup-row">
                          <span>{row.spawn.cwd}</span>
                          <button type="button" className="rd-onboard__custom" data-pickup-resume={row.spawn.cwd} aria-label={row.label} title="Opens Claude Code's own list of this folder's conversations in a terminal panel"
                            onClick={() => { onPickUp([row.spawn], false); setPlaced((p) => new Set(p).add(row.spawn.cwd)) }}>{PICKUP_WORDS.resumeButton} {row.spawn.cwd.split('/').filter(Boolean).pop() ?? row.spawn.cwd}</button>
                        </p>
                      ))}
                      <small>{PICKUP_WORDS.after}</small>
                    </section>
                  )}
                  {onCheckUpdates !== undefined && (
                    <label className="rd-onboard__update-ask">
                      <input type="checkbox" data-onboard-update-check="" checked={updates} onChange={(e) => { setUpdates(e.target.checked); onCheckUpdates(e.target.checked) }} />
                      <span>{UPDATE_ASK.label}<small>{UPDATE_ASK.hint}</small></span>
                    </label>
                  )}
                </>
              )}
              {step === 'task' && (
                <>
                  <h1 ref={titleRef} tabIndex={-1} className="rd-onboard__title">First task</h1>
                  {/* The handoff rides the sentence as data, never as visible text: the
                      sheet's id under the sentence read as stray text (FR1's walk). */}
                  <p className="rd-onboard__lead" data-handoff={FIRST_TASK_HANDOFF.sheet} data-spawns={FIRST_TASK_HANDOFF.spawns ? 'true' : 'false'}>Start a task opens the new-task sheet. Describe the work there. Nothing starts until you send it.</p>
                  {onPractice !== undefined && (
                    <p className="rd-onboard__practice">
                      <span>{PRACTICE.sentence}</span>
                      <button type="button" className="rd-onboard__custom" data-onboard-practice="" title="Makes the practice repository and opens the new-task sheet on it; nothing starts until you send it"
                        onClick={() => onPractice({ workspaceName: name.trim(), enabled: view.rows.filter((row) => row.enabled).map((row) => row.id) })}>{PRACTICE.button}</button>
                    </p>
                  )}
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
