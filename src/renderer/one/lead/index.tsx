import { useRef, useState, type JSX } from 'react'
import { agentIdOf, busyWith, ROOM_RULE_WORDS, ROOM_RULES, type RoomRule } from '@shared/rooms'
import { appPasteboard, Button, Chip, Choice, PromptBar, type PromptHandle } from '@renderer/eight'
import type { PartProps } from '../contract'
import { useRooms } from '../use-rooms'
import { folderOf } from './desk'
import { deskFor, useDesk } from './desk-for'
import { LeadSheet } from './sheet'
import { tellAgent, useFiles, useLikelyFolder } from './say'
import { folderName, nowLine } from './words'
import './lead.css'

/**
 * M1132. The prompt bar and the lead, at every level. What a sentence does
 * depends on where you are: on the floor it starts a room, in a room it adds to
 * that room's plan, on a screen it goes to that agent and to nobody else. The
 * bar says which, in its words and on its button.
 */
const pasteboard = typeof window === 'undefined' ? undefined : appPasteboard()

export default function LeadPart({ engine, place, go }: PartProps): JSX.Element | null {
  const desk = deskFor(engine)
  const state = useDesk(desk)
  const rooms = useRooms(engine.rooms)
  const [text, setText] = useState('')
  const [rule, setRule] = useState<RoomRule>('ask')
  const [chosen, setChosen] = useState<string>()
  const [open, setOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const files = useFiles()
  const bar = useRef<PromptHandle>(null)

  const teammates = engine.teammates ?? []
  const roomId = place.level === 'floor' ? undefined : place.roomId
  const room = rooms?.find((r) => r.id === roomId)
  const known = room === undefined ? undefined : folderOf(room, teammates) ?? state.drafts.find((d) => d.roomId === room.id)?.folder
  const guess = useLikelyFolder(engine, place.level !== 'screen' && known === undefined && chosen === undefined)
  const folder = known ?? chosen ?? guess ?? state.folder
  if (rooms === null) return null

  const seat = place.level === 'screen' ? room?.team.find((s) => s.panelId === place.panelId) : undefined
  const agent = place.level !== 'screen' ? undefined : teammates.find((t) => agentIdOf({ teammateId: t.id }) === seat?.agentId)?.name || 'this agent'
  const nameOf = (id: string): string => teammates.find((t) => `t:${t.id}` === id)?.name || 'an agent'
  const placeholder = agent !== undefined ? `Tell ${agent} something` : room !== undefined ? `Add something to “${room.name}”` : 'Say what you want done'
  const writing = text.trim() !== '' || files.list.length > 0
  const thinking = state.drafts.filter((d) => d.state === 'thinking' && (roomId === undefined || d.roomId === roomId))

  const choose = async (): Promise<string | undefined> => {
    const got = await window.canvas.teammate.choosePlace()
    if (got === null) return undefined
    const root = await window.canvas.git.root(got).catch(() => null)
    if (root === null) { desk.say(`${folderName(got)} is not a git repository. Each agent works in its own copy, and git makes those`); return undefined }
    desk.clear()
    setChosen(root)
    return root
  }

  const send = async (): Promise<void> => {
    if (sending) return
    setSending(true)
    try {
      desk.clear()
      const paths = await files.ready()
      const words = text.trim()
      if (place.level === 'screen') {
        const why = await tellAgent(engine, place.panelId, paths.length === 0 ? words : [words, ...paths].join('\n').trim())
        if (why !== undefined) { desk.say(`${agent === 'this agent' ? 'This agent' : agent} did not get that: ${why}`); return }
      } else {
        const at = folder ?? await choose()
        if (at === undefined) return
        const r = await desk.ask({ goal: words === '' ? 'Do what the attached files ask for' : words, folder: at, files: paths, ...(roomId === undefined ? { rule } : { roomId }) })
        if (!r.ok) { desk.say(r.reason); return }
        setOpen(false)
        if (place.level !== 'room') go({ level: 'room', roomId: r.value.roomId })
      }
      setText('')
      files.clear()
    } catch (e) {
      desk.say(e instanceof Error ? e.message : String(e))
    } finally { setSending(false) }
  }

  const now = nowLine(state, rooms, roomId, Date.now(), nameOf)
  const asksWhere = writing && place.level !== 'screen' && (roomId === undefined || known === undefined)
  return (
    <div className="lead" data-level={place.level}>
      {open && <LeadSheet desk={desk} state={state} rooms={rooms} roomId={roomId} go={go} agentName={nameOf} onClose={() => setOpen(false)} />}
      {!open && now !== null && (now.trouble || (place.level !== 'screen' && !asksWhere)) && (
        <div className="lead__now" role={now.trouble ? 'alert' : 'status'} data-trouble={now.trouble}>
          <span key={now.line} title={now.line}>{now.line}</span>
          {now.go !== undefined && <Button look="quiet" onClick={() => go({ level: 'room', roomId: now.go as string })}>Read it</Button>}
          {now.undo !== undefined && <Button look="quiet" onClick={() => { void desk.undo(now.undo as string) }}>Undo</Button>}
          {now.trouble && <Button look="quiet" onClick={desk.clear}>Close</Button>}
        </div>
      )}
      {asksWhere && (
        <div className="lead__where">
          <Chip onClick={() => { void choose() }}>{folder === undefined ? 'Choose a repository' : <>In <b title={folder}>{folderName(folder)}</b></>}</Chip>
          {roomId === undefined && <Choice label="When to ask you" value={rule} onChange={setRule} options={ROOM_RULES.map((id) => ({ id, label: ROOM_RULE_WORDS[id] }))} />}
        </div>
      )}
      <PromptBar
        ref={bar} value={text} onChange={setText} onSend={() => { void send() }} placeholder={placeholder}
        sendLabel={place.level === 'screen' ? 'Send' : roomId === undefined ? 'Start' : 'Add'}
        attachments={files.list} onFiles={files.add} onRemoveAttachment={files.remove} pasteboard={pasteboard} onRefused={desk.say}
        onLead={() => setOpen((o) => !o)} leadOpen={open}
        thinking={thinking.length > 0} onStop={thinking.length > 0 ? () => { for (const d of thinking) desk.drop(d.id) } : undefined}
        awake={rooms.some((r) => r.team.some((s) => busyWith(r, s.agentId) !== undefined))}
      />
    </div>
  )
}
