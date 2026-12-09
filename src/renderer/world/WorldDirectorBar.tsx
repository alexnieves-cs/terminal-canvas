import { useEffect, useRef, useState, type JSX, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { getAgent, getAgentIds, getJournal, setReplayAt, worldNow } from './agent-world-store'
import { getWorldContext } from './world-context-store'
import { beatsFrom, caption, pickShot, type Shot } from './world-director'
import { setLens } from './world-lens'
import { lensFacts } from './world-lens-layout'
import type { CameraApi } from './world-set'
import { playCue, setSoundOn, soundOn } from './world-sound'
import { noteChange } from './world-idle'

/**
 * M711–M713. The Director, TV mode, the night replay and the sound switch —
 * plain DOM, no three.js (`wl.door.1`).
 *
 * DIRECTOR: once a second the beats are scored (world-director.ts) and, on a
 * cut, the camera glides to the beat's agent through `CameraApi.focus` — the
 * same door the tour and ⌘J use, so the Director cannot frame anything a
 * person could not. The lower third says what the shot is, politely, to a
 * screen reader too. It runs in the Studio, where an agent IS a robot.
 *
 * TV: the room with its chrome folded away, inside the main window (Alex's
 * call, 2026-12-08), for a second screen. Esc leaves it.
 *
 * NIGHT REPLAY: the last hour played back at 60× through the room's own
 * replay (`setReplayAt`), the Director cutting as it goes. It never leaves the
 * app — a recording would be a second binary export with no gate (CLAUDE.md's
 * PNG rule does not generalise), so there is none.
 *
 * SOUND: off until switched on; a soft cue on each cut (world-sound.ts).
 */

const TICK_MS = 1000
const REPLAY_SPAN_MS = 60 * 60_000
const REPLAY_SPEED = 60
const REPLAY_TICK_MS = 100

function factsNow() {
  const ctx = getWorldContext()
  const now = worldNow()
  const ids = getAgentIds().filter((id) => !id.startsWith('world:'))
  return lensFacts({
    agents: ids.map((id) => ({ id, name: getAgent(id)?.name ?? id, status: getAgent(id)?.status ?? 'idle', taskId: null })),
    journal: getJournal().filter((e) => e.at <= now),
    tasks: ctx.tasks,
    handoffs: ctx.handoffs,
    now
  })
}

export function WorldDirectorBar({ camera }: { camera: RefObject<CameraApi | null> }): JSX.Element {
  const [on, setOn] = useState(false)
  const [tv, setTv] = useState(false)
  const [replaying, setReplaying] = useState(false)
  const [sound, setSound] = useState(soundOn())
  const [line, setLine] = useState('')
  const shot = useRef<Shot | null>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => { setHost(document.querySelector<HTMLElement>('[data-world-view]')) }, [])

  useEffect(() => {
    if (!on) { shot.current = null; setLine(''); return }
    setLens('studio')
    const tick = (): void => {
      const facts = factsNow()
      const now = facts.now
      const next = pickShot(beatsFrom({ facts, now }), shot.current, now)
      if (next === null) { setLine('A quiet room. The Director waits for something to happen.'); return }
      if (next !== shot.current) {
        const cut = shot.current === null || next.beat.subject !== shot.current.beat.subject || next.beat.kind !== shot.current.beat.kind
        shot.current = next
        if (cut) {
          // A cut is a glide: run the room full for it, idle or not.
          noteChange()
          camera.current?.focus(next.beat.subject)
          playCue(next.beat.kind)
        }
      }
      setLine(caption(next.beat, getAgent(next.beat.subject)?.name ?? next.beat.subject))
    }
    tick()
    const timer = window.setInterval(tick, TICK_MS)
    return () => window.clearInterval(timer)
  }, [on, camera])

  // TV mode marks the view; the stylesheet folds the chrome. Esc leaves it before anything else hears it.
  useEffect(() => {
    const view = document.querySelector<HTMLElement>('[data-world-view]')
    if (view === null) return
    if (tv) view.dataset['tv'] = ''
    else delete view.dataset['tv']
    if (!tv) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setTv(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('keydown', onKey, true); delete view.dataset['tv'] }
  }, [tv])

  useEffect(() => {
    if (!replaying) return
    const end = Date.now()
    let t = end - REPLAY_SPAN_MS
    setReplayAt(t)
    const timer = window.setInterval(() => {
      t += REPLAY_TICK_MS * REPLAY_SPEED
      if (t >= end) { setReplaying(false); return }
      setReplayAt(t)
    }, REPLAY_TICK_MS)
    return () => { window.clearInterval(timer); setReplayAt(null) }
  }, [replaying])

  return (
    <div className="world-director" data-on={on ? '' : undefined}>
      <div className="world-director__bar" role="group" aria-label="Director">
        <button type="button" aria-pressed={on} onClick={() => setOn((v) => !v)} title="The camera follows what matters most, on its own">Director</button>
        <button type="button" aria-pressed={tv} onClick={() => { setTv((v) => !v); setOn(true) }} title="Fold the chrome away and let the Director run (Esc to leave)">TV</button>
        <button type="button" aria-pressed={replaying} onClick={() => { setReplaying((v) => !v); setOn(true) }} title="Play the last hour back at 60 times speed">Replay hour</button>
        <button type="button" aria-pressed={sound} onClick={() => { const next = !sound; setSoundOn(next); setSound(next) }} title="Soft sounds on each cut (off by default)">Sound</button>
      </div>
      {/* The lower third belongs to the view, not the top bar: portalled to the bottom of the room. */}
      {host === null ? null : createPortal(<p className="world-director__caption" aria-live="polite" hidden={!on || line === ''}>{line}</p>, host)}
    </div>
  )
}
