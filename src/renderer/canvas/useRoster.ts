import { useState, useRef, useCallback, useEffect } from 'react'
import type { PresetRow } from '@renderer/palette/commands'
import { EMPTY_PRESETS } from './canvas-constants'
import type { PersistedTeammate } from '@shared/teammates'
import { type PersistedRoutine, ROUTINE_PROMPT } from '@shared/routines'
import { insertIntoComposer } from '@renderer/chat/chat-store'
import type { useLateRefs } from './useLateRefs'

/**
 * The rows the palette and the navigator list: presets, teammates, routines.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseRosterDeps {
  beginNewChatRef: ReturnType<typeof useLateRefs>['beginNewChatRef']
}

export function useRoster(deps: UseRosterDeps) {
  const {
    beginNewChatRef
  } = deps
  // Loaded on mount AND whenever the palette opens — but never on a
  // subscription: availability is probed once at startup anyway (a brew
  // install mid-session is a known limit of M5a, not something a subscription
  // here would fix), and reloading after every mutation is enough because main
  // is the only side that knows what the store now says. The mount-time load
  // is the effect twelve lines below, added by M8a: until then this list was
  // palette-only, and the comment here still said so — see that effect for why
  // the top bar cannot wait for a first Cmd+K.
  const [presetRows, setPresetRows] = useState<PresetRow[]>(EMPTY_PRESETS)
  // M137. Read by `runWorkflow`, which is installed once (a fired trigger
  // reaches it through a ref), so the rows it refuses against must be live.
  const presetRowsRef = useRef(presetRows)
  presetRowsRef.current = presetRows
  // M100. The roster: loaded once, reloaded after every save; a ref for the
  // sheet's submit and the palette's actions, state for the pane.
  const [teammates, setTeammates] = useState<PersistedTeammate[] | null>(null)
  const teammatesRef = useRef<PersistedTeammate[]>([])
  const [selectedTeammateId, setSelectedTeammateId] = useState<string | null>(null)
  // M1003. Answers when the mirror is current, so a caller that saves a teammate and starts it can wait.
  const reloadTeammates = useCallback(async (): Promise<void> => {
    const rows = await window.canvas.teammate.list()
    teammatesRef.current = rows
    setTeammates(rows)
  }, [])
  useEffect(() => { void reloadTeammates() }, [reloadTeammates])
  // A teammate's display name: its own name, its id when that name is blank,
  // nothing when the roster does not hold it. ONE resolution for the rail's
  // rows and (M428) the back's cards, so the two cannot name one agent twice.
  const teammateNameOf = useCallback((teammateId: string): string | undefined => {
    const t = (teammates ?? []).find((x) => x.id === teammateId)
    return t === undefined ? undefined : (t.name.trim() === '' ? t.id : t.name)
  }, [teammates])
  // M101. Routines: the list for the pane, and the TICK — main fires, the
  // renderer mints a fresh chat as the teammate, sends the prompt (a routine
  // is scheduled work: the send is the point — the design rule rides its
  // system prompt), inserts the plan line for the record, and reports the
  // run back through the one save door so the row says what happened.
  const [routines, setRoutines] = useState<PersistedRoutine[] | null>(null)
  const reloadRoutines = useCallback(() => { void window.canvas.routine.list().then(setRoutines) }, [])
  useEffect(() => { reloadRoutines() }, [reloadRoutines])
  // `beginNewChatRef` is declared further down (the M80/M81 mint ref) and is
  // read only inside the listener, after every render has assigned it.
  useEffect(() => window.canvas.routine.onFire((routine) => {
    const mint = beginNewChatRef.current
    void (async () => {
      const mate = teammatesRef.current.find((t) => t.id === routine.teammateId)
      const result = await mint({ cwd: mate?.places[0] ?? '', title: routine.name, teammateId: routine.teammateId, appendSystemPrompt: ROUTINE_PROMPT, routine: true })
      const at = Date.now()
      if (result.kind === 'refused') {
        const latestR = (await window.canvas.routine.list()).find((r) => r.id === routine.id) ?? routine
        await window.canvas.routine.save({ ...latestR, lastRun: { at, outcome: 'refused', error: result.reason } })
        reloadRoutines()
        return
      }
      // The id the mint answered — never "the newest chat", which a user's own
      // chat could be (the verifier's finding).
      const panelId = result.id
      // Merge onto the LATEST record: a pause saved while the mint was in flight
      // must not be overwritten by the fire's stale payload.
      const latest = (await window.canvas.routine.list()).find((r) => r.id === routine.id) ?? routine
      if (panelId !== undefined) {
        const answer = await window.canvas.agentSession.send(panelId, routine.prompt)
        const refused = typeof answer === 'object' ? answer.refused : answer.startsWith('refused') || answer === 'no-session' ? answer : undefined
        if (routine.plan !== undefined && routine.plan.trim() !== '') insertIntoComposer(panelId, routine.plan)
        await window.canvas.routine.save({ ...latest, lastRun: { at, outcome: refused === undefined ? 'started' : 'refused', panelId, ...(refused === undefined ? {} : { error: refused }) } })
      }
      reloadRoutines()
    })()
  }), [reloadRoutines])

  return { presetRows, setPresetRows, presetRowsRef, teammates, teammatesRef, selectedTeammateId, setSelectedTeammateId, reloadTeammates, teammateNameOf, routines, reloadRoutines }
}
