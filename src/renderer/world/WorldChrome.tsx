import { useEffect, useMemo, useRef, useState, type FormEvent, type JSX, type KeyboardEvent, type RefObject } from 'react'
import { matchShortcut, type ShortcutEvent } from '@shared/shortcuts'
import { KindChat, Minus, Plus, Send } from '@renderer/icons'
import { getAgent, postTeamAsk, replayAt, useAgentIds, useReplayAt, worldNow } from './agent-world-store'
import { badgeFor } from './world-facts'
import { getWorldContext, useWorldActions, useWorldContext, worldActions } from './world-context-store'
import { WorldFocusSheet } from './WorldFocusSheet'
import { useWorldCamera } from './WorldCameraPanel'
import { askTarget, clearFocus, CONTROL_SELECTOR, engageFocus, enterOpens, FIELD_SELECTOR, focusCrumb, focusedAgent, focusPreview, openableFrom, OVERLAY_SELECTOR, pickAnnouncement, selectAgent, selectedAgent, setFocusPreview, stepPick, useFocusedAgent, useFocusPreview, useSelectedAgent, type FocusPreview } from './world-select'
import { isWorldOn } from './world-toggle'
import { registerFollow } from '../canvas/follow-door'
import { useRoster, useWaiting } from './world-roster'
import { WorldMinimap } from './WorldMinimap'
import { WorldPeers } from './WorldPeers'
import { WorldTime } from './WorldTime'
import { ASK_MAX, askText, legendEntries, type CameraApi } from './world-set'

/**
 * The overlay chrome over the 3D room (M416), after the reference's layout:
 * "Fit room" and the zoom pair bottom-left, the "Ask your team" pill
 * bottom-centre, and a status legend along the bottom edge — a dot in each
 * live agent's colour and its name.
 *
 * Plain DOM, and it imports NO three.js: it is rendered by the lazily-loaded
 * WorldView but is not part of the three importer set (`verify:world
 * world.door.1`), so nothing here may start to. The camera is reached through
 * the `CameraApi` WorldView fills in; the roster is the live agents the store
 * says.
 *
 * The pill SENDS (M422). It was a board post with no agent behind it (M416),
 * honest but a dead end; now it is addressed — to the robot a person picked,
 * or the only live agent that can take a message, or whoever the "To" picker
 * names — and it goes through Canvas's own send door (`worldActions().send`,
 * the composer's `agentSession.send`). What came back is said beside the
 * field: sent, or the refusal's own sentence with the draft kept. A sent
 * request is also written on the board (`postTeamAsk`), so the room keeps a
 * line of what was asked of whom. A terminal agent takes no message from
 * here — its input is a PTY, and typing into one from across the room is how
 * a stray Enter runs a command — so the picker names chat agents only.
 *
 * Escape inside the field clears and leaves it (WorldStage ignores an Escape
 * that lands in an input, on purpose, so this one does not also drop the
 * person out of the view).
 */

/** How long the "Sent" line stays. */
const POSTED_MS = 2600

/** The breadcrumb's separator. A path, so the chevron is not a text glyph. */
function CrumbSep(): JSX.Element {
  return (
    <svg className="world-crumb__sep" width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
      <path d="M2.2 1.2 L5.6 4 L2.2 6.8" fill="none" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  )
}

/**
 * `flat` (M431): the chrome over the flat room (`WorldFlat`, no WebGL), which
 * has no camera to fit or zoom — those buttons are left out rather than shown
 * dead. Everything else is the same chrome, through the same doors.
 */
export function WorldChrome({ camera, flat = false }: { camera: RefObject<CameraApi | null>; flat?: boolean }): JSX.Element {
  const roster = useRoster()
  // The first-seen order the robots take their colours from, so a dot is its robot's shell.
  const order = useAgentIds()
  const legend = useMemo(() => legendEntries(roster, order), [roster, order])
  const picked = useSelectedAgent()
  const focusedId = useFocusedAgent()
  const ctx = useWorldContext()
  const preview = useFocusPreview()
  const actions = useWorldActions()
  const cam = useWorldCamera(camera)
  const camRef = useRef(cam)
  camRef.current = cam
  // A pick glides in through W3's camera. Esc and ⌘Esc set `stepping` first so
  // this effect does not fit() over the pose those keys just asked for.
  const followed = useRef(false)
  const stepping = useRef<'room' | 'plan' | null>(null)
  useEffect(() => {
    if (picked !== null) {
      if (focusedAgent() !== picked) engageFocus(picked)
      followed.current = true
      camRef.current.follow()
      return
    }
    if (!followed.current) return
    followed.current = false
    const step = stepping.current
    stepping.current = null
    if (step === 'plan' || step === 'room') return
    camRef.current.fit()
  }, [picked])
  const sendable = useMemo(() => roster.filter((a) => actions?.canSend(a.agentId) ?? false), [roster, actions])
  const inRoom = useRef<readonly string[]>([])
  inRoom.current = roster.map((a) => a.agentId)
  const target = askTarget(picked, roster.map((a) => a.agentId), (id) => actions?.canSend(id) ?? false)
  const targetName = roster.find((a) => a.agentId === target)?.name ?? null
  const [draft, setDraft] = useState('')
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const [sending, setSending] = useState(false)
  const timer = useRef<number | null>(null)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current) }, [])
  // M497 (R-052). The HUD's Follow, beside Work / Plan / Map, is this camera's
  // follow. The flat room has no camera, so it registers nothing and the HUD
  // paints no Follow there; with no robot picked the control says so.
  useEffect(() => {
    if (flat) return undefined
    return registerFollow({
      run: () => camRef.current.follow(),
      ...(picked === null ? { disabledReason: 'Pick a robot to follow' } : {})
    })
  }, [flat, picked])

  const say = (next: { ok: boolean; text: string }): void => {
    setSaid(next)
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setSaid(null), next.ok ? POSTED_MS : POSTED_MS * 2)
  }
  const submit = (event: FormEvent): void => {
    event.preventDefault()
    const text = askText(draft)
    if (text === null || target === null || actions === null || sending || past) return
    const name = targetName ?? target
    setSending(true)
    void actions.send(target, text).then((refusal) => {
      setSending(false)
      if (refusal !== null) { say({ ok: false, text: `Not sent to ${name}: ${refusal}` }); return }
      postTeamAsk(`${name}: ${text}`)
      setDraft('')
      say({ ok: true, text: `Sent to ${name}` })
    })
  }
  const onKey = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    setDraft('')
    field.current?.blur()
  }
  // M429, retargeted at M452 (R-072). Bare Enter glides in (`engageFocus`).
  // The panel open is ⌘Enter (`step-in`), through the same `open` and the same
  // gate (`openableFrom`). Never Enter that belongs elsewhere (`enterOpens`): in a
  // field (the Ask pill sends on Enter), on a focused button (its own
  // activation — the card's Approve is a button), in an open menu or dialog,
  // a chord, an IME composing, a held key repeating. Read from the stores at
  // the keypress, so the listener is made once; and only while the room is
  // ON, since the chrome is still mounted during the move back.
  useEffect(() => {
    const onEnter = (event: globalThis.KeyboardEvent): void => {
      const el = event.target instanceof HTMLElement ? event.target : null
      const facts = {
        key: event.key,
        repeat: event.repeat,
        modified: event.metaKey || event.ctrlKey || event.altKey || event.shiftKey,
        composing: event.isComposing,
        inField: el?.closest(FIELD_SELECTOR) != null,
        onControl: el?.closest(CONTROL_SELECTOR) != null,
        overlayOpen: document.querySelector(OVERLAY_SELECTOR) !== null
      }
      if (!enterOpens(facts) || !isWorldOn()) return
      const id = selectedAgent()
      const door = worldActions()
      if (!openableFrom(id, replayAt() !== null, door)) return
      // Only a robot standing in the room (WorldView also lets a departed pick go; this is the keypress's own look).
      if (!inRoom.current.includes(id)) return
      event.preventDefault()
      // M452. Bare Enter glides in. The panel open is ⌘Enter (`step-in`),
      // through this same door, so a second path never grows. The effect
      // follows when the pick changes; follow here only when it was already picked.
      const wasPicked = selectedAgent() === id
      const wasFocused = focusedAgent() === id
      engageFocus(id)
      if (wasPicked && !wasFocused) camRef.current.follow()
    }
    window.addEventListener('keydown', onEnter)
    return () => window.removeEventListener('keydown', onEnter)
  }, [])
  // Capture, so this runs before WorldStage's bubble Escape (that one leaves
  // the world, and it ignores defaultPrevented). ⌘Esc is step-out: the plan
  // tier. ⌘Enter is step-in: the same open door bare Enter used to call.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (!isWorldOn()) return
      const el = event.target instanceof HTMLElement ? event.target : null
      const inField = el?.closest(FIELD_SELECTOR) != null
      const chord = matchShortcut({
        metaKey: event.metaKey || event.ctrlKey,
        ctrlKey: false,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        code: event.code
      } satisfies ShortcutEvent)
      if (chord?.id === 'step-out') {
        event.preventDefault()
        event.stopPropagation()
        stepping.current = 'plan'
        clearFocus()
        camRef.current.setTier('plan')
        return
      }
      if (chord?.id === 'step-in') {
        const id = selectedAgent()
        const door = worldActions()
        if (!openableFrom(id, replayAt() !== null, door)) return
        if (!inRoom.current.includes(id)) return
        event.preventDefault()
        event.stopPropagation()
        door!.open(id)
        return
      }
      if (chord?.id === 'allow') {
        const id = focusedAgent()
        if (id === null) return
        const shown = focusPreview()
        const requestId = (shown !== null && shown.agentId === id ? shown.requestId : undefined)
          ?? getWorldContext().approvals.find((item) => item.agentId === id)?.requestId
        const door = worldActions()
        if (requestId === undefined || requestId === '' || door === null || replayAt() !== null) return
        event.preventDefault()
        door.answer(id, requestId, true)
        return
      }
      // M705. ] and [ step the pick through the room. A pick glides in and opens its close-up
      // (the effect on `picked` above), so the keyboard reaches every robot, not only the waiting ones.
      if (chord?.id === 'world-next' || chord?.id === 'world-prev') {
        if (inField || event.repeat) return
        const next = stepPick(inRoom.current, selectedAgent(), chord.id === 'world-next' ? 1 : -1)
        if (next === null) return
        event.preventDefault()
        event.stopPropagation()
        selectAgent(next)
        return
      }
      if (event.key !== 'Escape' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      if (inField || focusedAgent() === null) return
      event.preventDefault()
      event.stopPropagation()
      stepping.current = 'room'
      clearFocus()
      camRef.current.fit()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  // The focus shot names a robot and a request the fixture's world status
  // does not put on the chat store. The app never calls it.
  useEffect(() => {
    const door = {
      focus(agentId: string): void { selectAgent(agentId) },
      show(next: FocusPreview): void { setFocusPreview(next) }
    }
    Object.defineProperty(window, '__rdW4', { configurable: true, value: door })
    return () => { Reflect.deleteProperty(window, '__rdW4') }
  }, [])
  // M422/M424: the decision table's count, over the room — a sign in the scene sat on the waiting
  // robots' own cards. A press picks the agent that has waited longest, so its request card stands full.
  const waiting = useWaiting()
  const firstName = waiting.length > 0 ? (getAgent(waiting[0]!)?.name ?? waiting[0]!) : null
  // M425: the past room takes no messages — the agent it shows may be somewhere else by now.
  const past = useReplayAt() !== null
  const placeholder = past ? 'Back to Live to ask' : sendable.length === 0 ? 'No agent here takes a message' : targetName !== null ? `Ask ${targetName}` : 'Ask your team'
  const crumb = focusedId === null ? null : focusCrumb(
    (preview !== null && preview.agentId === focusedId ? preview.taskTitle : null) ?? ctx.tasks.find((item) => item.members.includes(focusedId))?.title ?? null,
    getAgent(focusedId)?.name ?? focusedId
  )
  // M705. Said aloud when the pick changes, so a person on a screen reader hears where ] and [ landed.
  const pickedRecord = picked === null ? undefined : getAgent(picked)
  const announce = picked === null || pickedRecord === undefined ? '' : pickAnnouncement(
    pickedRecord.name,
    badgeFor(pickedRecord, worldNow(), past ? false : ctx.facts[picked]?.held !== undefined).word,
    roster.findIndex((a) => a.agentId === picked),
    roster.length
  )
  const stepBack = (): void => {
    stepping.current = 'room'
    clearFocus()
    camRef.current.fit()
  }

  return (
    <div className="world-chrome" data-world-chrome data-flat={flat ? '' : undefined}>
      <p className="sr-only" role="status" aria-live="polite" data-world-pick-said>{announce}</p>
      {crumb === null ? null : (
        <nav className="world-crumb" data-world-crumb aria-label="Where you are">
          <button type="button" onClick={stepBack} aria-label="World">{crumb[0]}</button>
          <CrumbSep />
          <span>{crumb[1]}</span>
          <CrumbSep />
          <span>{crumb[2]}</span>
          <span aria-hidden="true">·</span>
          <kbd>Esc</kbd>
        </nav>
      )}
      <WorldFocusSheet />
      <WorldTime camera={camera} />
      <WorldPeers camera={camera} />
      {/* M434: the minimap reads the 3D camera; the flat room has none. */}
      {flat ? null : <WorldMinimap camera={camera} />}
      {flat ? null : (
        <div className="world-tools" role="group" aria-label="Camera">
          <button type="button" className="world-tools__fit" onClick={() => camera.current?.fit()} data-world-fit>Fit room</button>
          <button type="button" className="world-tools__step" aria-label="Zoom out" title="Zoom out" onClick={() => camera.current?.zoom(-1)} data-world-zoom="out"><Minus size={14} /></button>
          <button type="button" className="world-tools__step" aria-label="Zoom in" title="Zoom in" onClick={() => camera.current?.zoom(1)} data-world-zoom="in"><Plus size={14} /></button>
        </div>
      )}

      <form className="world-ask" onSubmit={submit} data-world-ask data-sending={sending ? '' : undefined}>
        <span className="world-ask__icon" aria-hidden="true"><KindChat size={16} /></span>
        <input
          ref={field}
          className="world-ask__field"
          type="text"
          value={draft}
          maxLength={ASK_MAX}
          placeholder={placeholder}
          aria-label="Ask your team"
          autoComplete="off"
          spellCheck={false}
          disabled={sendable.length === 0 || past}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKey}
        />
        {/* Who it goes to — the picked robot, set from here too. One control, so the addressee is never a guess. */}
        <select
          className="world-ask__to"
          aria-label="Send to"
          value={target ?? ''}
          disabled={sendable.length === 0}
          onChange={(event) => selectAgent(event.target.value === '' ? null : event.target.value)}
          data-world-ask-to
        >
          {target === null ? <option value="">To…</option> : null}
          {sendable.map((a) => <option key={a.agentId} value={a.agentId}>To {a.name}</option>)}
        </select>
        <button type="submit" className="world-ask__send" aria-label={targetName !== null ? `Send to ${targetName}` : 'Send'} title={targetName !== null ? `Send to ${targetName}` : 'Pick who to ask'} disabled={draft.trim() === '' || target === null || sending}><Send size={14} /></button>
        <span className={`world-ask__posted${said !== null && !said.ok ? ' world-ask__posted--refused' : ''}`} role="status" aria-live="polite">{said?.text ?? ''}</span>
      </form>

      {waiting.length > 0 ? (
        <button type="button" className="world-requests" onClick={() => selectAgent(waiting[0]!)} data-world-requests>
          <strong>{waiting.length === 1 ? '1 request' : `${waiting.length} requests`}</strong>
          <span>{waiting.length === 1 ? `${firstName} is waiting on you` : `${firstName} has waited longest`}</span>
        </button>
      ) : null}

      <ul className="world-legend" aria-label="Live agents" data-world-legend>
        {legend.shown.length === 0 ? <li className="world-legend__none">No live agents</li> : null}
        {legend.shown.map((entry) => (
          <li key={entry.agentId} className="world-legend__item">
            <span className="world-legend__dot" style={{ background: entry.color }} aria-hidden="true" />
            <span className="world-legend__name">{entry.name}</span>
          </li>
        ))}
        {legend.more > 0 ? <li className="world-legend__more">+{legend.more} more</li> : null}
      </ul>
    </div>
  )
}
