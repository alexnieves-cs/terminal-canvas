import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type { PersistedWorkItem } from '@shared/work-items'
import type { RunRow } from '@shared/run-ledger'
import { useOf, type RuleConsiderResult } from '@shared/accept-rules'
import { isTerminalPanel } from '@renderer/panels/panels'
import { useLedgerRows, useReceipt } from '@renderer/decisions/useReceipt'
import { askRoom, noteRoom, readUses } from '@renderer/rules/ask-room'
import type { OneEngine } from '../contract'
import { useRooms } from '../use-rooms'
import { DecideDoor } from './decide-door'
import { askable, recordEvent, recordMerge, stays, unrecorded } from './record'

/**
 * M1140. LANDS WHAT A ROOM'S RULE ACCEPTS, always mounted, drawing nothing.
 *
 * It decides nothing. It says which piece is at its last step and hands over
 * the receipt; main reads the room, the change, the runs and what the agents
 * did for itself, and merges or says why not (`main/accept-rules.ts`). What
 * main did is then written into the room, from main's answer when it is here
 * to hear it and from the book of uses when it was not.
 *
 * When the rule cannot take a piece, nothing else in the room would say so: the
 * room does not ask you about work its rule answers for. So a reason that has
 * not gone away is written down as a block, and that does wait for you.
 *
 * M1210. The door for answers from outside the window is mounted here too, as
 * the other half of what lands work with nobody at the sheet.
 */
const ASK_AGAIN_MS = 60_000

export default function RuleAccept({ engine }: { engine: OneEngine }): JSX.Element {
  const rooms = useRooms(engine.rooms)
  const { workItems } = engine
  useMissed(engine)
  const ids = askable(rooms, workItems)
  const items = workItems.filter((w) => ids.includes(w.id))
  return <><DecideDoor engine={engine} />{items.length > 0 && <Asking engine={engine} items={items} />}</>
}

/** A merge the room has not heard of. Read from main's book first: "by something else" is only true once that is known not to have it. */
function useMissed(engine: OneEngine): void {
  const { rooms: client, workItems } = engine
  const missed = unrecorded(useRooms(client), workItems)
  const key = missed.map((i) => `${i.id} ${i.merged.sha}`).join('\n')
  const [again, setAgain] = useState(0)
  useEffect(() => {
    if (key === '') return undefined
    let live = true
    // Whoever merged it writes it down in the same breath, so this waits a moment for them.
    const timer = setTimeout(() => {
      void readUses().then(async (uses) => {
        if (!live) return
        if (uses === null) { setTimeout(() => { if (live) setAgain((n) => n + 1) }, ASK_AGAIN_MS); return }
        for (const i of missed) {
          const room = useOf(uses, i)?.room
          const r = await client.change((rs) => recordMerge(rs, i.id, room === undefined ? { by: 'outside' } : { by: 'rule', grant: room }, i.merged, Date.now()))
          if (!r.ok) console.warn(`the room could not record a merge: ${r.reason}`)
        }
      })
    }, 1500)
    return () => { live = false; clearTimeout(timer) }
  }, [key, again, client]) // eslint-disable-line react-hooks/exhaustive-deps
}

function Asking({ engine, items }: { engine: OneEngine; items: PersistedWorkItem[] }): JSX.Element {
  const [token, setToken] = useState(0)
  const refresh = useCallback(() => setToken((n) => n + 1), [])
  useEffect(() => {
    const timer = setInterval(refresh, ASK_AGAIN_MS)
    window.addEventListener('focus', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [refresh])
  const rows = useLedgerRows(engine.panels.filter(isTerminalPanel).map((p) => p.rect.id), token)
  return <>{items.map((item) => <Ask key={item.id} item={item} engine={engine} rows={rows} token={token} refresh={refresh} />)}</>
}

const stuck = (reason: string): RuleConsiderResult => ({ kind: 'waiting', ruleId: '', reason })

function Ask({ item, engine, rows, token, refresh }: { item: PersistedWorkItem; engine: OneEngine; rows: RunRow[] | null; token: number; refresh: () => void }): null {
  const context = engine.taskContextFor(item.id)
  const memberIds = engine.taskMemberships(engine.panels, [item])[0]?.members.map((m) => m.panelId) ?? []
  const { receipt, checks } = useReceipt({ item, handoff: context?.handoff, context, memberIds, panels: engine.panels, rows, token, onRefresh: refresh, withFiles: false })
  // The lane is read again with the minute: a terminal's edit ends no agent's turn, which is the only other thing that reads it.
  const reread = useRef(context?.onRefresh)
  reread.current = context?.onRefresh
  useEffect(() => { if (token > 0) reread.current?.() }, [token])

  const unread = checks === null || context === undefined
  const said = useMemo(() => JSON.stringify([receipt, unread, token]), [receipt, unread, token])
  useEffect(() => {
    let live = true
    // What cannot be asked about is a reason like any other: left out, it would wait here for ever with nobody told.
    const answer: Promise<RuleConsiderResult> = unread
      ? Promise.resolve(stuck(context === undefined ? 'its changes have not been read' : 'its checks have not been read'))
      : askRoom(item.id, receipt).catch((e: unknown) => stuck(`the app could not be asked: ${e instanceof Error ? e.message : String(e)}`))
    void answer.then(async (r) => {
      // The merge happened whether or not this is still on screen. The room first, so nothing reads the task as merged by somebody else.
      if (r.kind === 'accepted') {
        const { use } = r
        const merged = { into: r.into, sha: r.sha, at: use.at }
        noteRoom(item.id, null)
        const kept = await engine.rooms.change((rs) => recordMerge(rs, item.id, use.room === undefined ? { by: 'outside' } : { by: 'rule', grant: use.room }, merged, use.at))
        if (!kept.ok) console.warn(`the room could not record a merge: ${kept.reason}`)
        engine.patchWorkItem(item.id, { state: 'done', merged })
        return
      }
      if (!live) return
      const w = noteRoom(item.id, r.kind === 'waiting' ? r : null)
      if (w === null || !stays(r, w, Date.now())) return
      await engine.rooms.change((rs) => recordEvent(rs, item.id, { kind: 'blocked', at: Date.now(), why: `The room's rule could not accept this: ${w.reason}` }))
    }, () => undefined)
    return () => { live = false }
  }, [said]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { noteRoom(item.id, null) }, [item.id])
  return null
}
