import { useEffect, useRef, useState, type JSX } from 'react'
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

const RULE_MEANS: Record<RoomRule, string> = {
  ask: 'You read the plan before anything starts',
  'ask-risky': 'It starts by itself, and asks you about anything risky',
  go: 'It starts by itself and accepts finished work. Only a risky request still asks you'
}

/** What was written and not sent, by workspace: it waits there for you, and does not follow you into another. */
const unsent = new Map<string, string>()

export default function LeadPart(props: PartProps): JSX.Element {
  return <Lead key={props.engine.workspaceId} {...props} />
}

function Lead({ engine, place, go }: PartProps): JSX.Element | null {
  const desk = deskFor(engine)
  const state = useDesk(desk)
  const rooms = useRooms(engine.rooms)
  const [text, write] = useState(() => unsent.get(engine.workspaceId) ?? '')
  const setText = (next: string): void => { unsent.set(engine.workspaceId, next); write(next) }
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  const [rule, setRule] = useState<RoomRule>('ask')
  const [chosen, setChosen] = useState<string>()
  const [open, setOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const files = useFiles()
  const bar = useRef<PromptHandle>(null)

  const teammates = engine.teammates ?? []
  const roomId = place.level === 'floor' ? undefined : place.roomId
  const room = rooms?.find((r) => r.id === roomId)
  const known = room === undefined ? undefined : state.folders[room.id] ?? folderOf(room, teammates)
  const guess = useLikelyFolder(engine, place.level !== 'screen' && known === undefined && chosen === undefined)
  // A room that cannot say where it works is asked about: the folder of another one is not an answer.
  const folder = known ?? chosen ?? (room === undefined ? guess ?? state.folder : undefined)
  const roomsNow = rooms ?? []
  const now = nowLine(state, roomsNow, roomId, Date.now(), (id) => teammates.find((t) => `t:${t.id}` === id)?.name || 'an agent')
  const [, redraw] = useState(0)
  useEffect(() => {
    if (now?.until === undefined) return undefined
    const t = setTimeout(() => redraw((n) => n + 1), Math.max(0, now.until - Date.now()) + 50)
    return () => clearTimeout(t)
  }, [now?.until])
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
      const brought = await files.ready()
      const lost = brought.find((a) => a.path === undefined)
      if (lost !== undefined) { desk.say(`“${lost.name}” ${lost.problem ?? 'could not be read'}. Take it off, or attach it again`); return }
      const paths = [...new Set(brought.flatMap((a) => a.path ?? []))]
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
        if (here.current && place.level !== 'room') go({ level: 'room', roomId: r.value.roomId })
      }
      // What was typed since is not what was sent.
      if (unsent.get(engine.workspaceId) === text) setText('')
      files.sent(brought)
    } catch (e) {
      desk.say(e instanceof Error ? e.message : String(e))
    } finally { setSending(false) }
  }

  const asksWhere = writing && place.level !== 'screen' && (roomId === undefined || known === undefined)
  return (
    <div className="lead" data-level={place.level}>
      {open && <LeadSheet desk={desk} state={state} rooms={rooms} roomId={roomId} go={go} agentName={nameOf} onClose={() => setOpen(false)} />}
      {/* There before its words are, or a screen reader does not hear them arrive. */}
      <div className="lead__line" role="status">{!open && now !== null && (now.trouble || (place.level !== 'screen' && !asksWhere)) && (
        <div className="lead__now" role={now.trouble ? 'alert' : undefined} data-trouble={now.trouble}>
          <span key={now.line} title={now.line}>{now.line}</span>
          {now.go !== undefined && <Button look="quiet" onClick={() => go({ level: 'room', roomId: now.go as string })}>Read it</Button>}
          {now.undo !== undefined && <Button look="quiet" onClick={() => { void desk.undo(now.undo as string); bar.current?.focus() }}>Undo</Button>}
          {now.trouble && <Button look="quiet" onClick={() => { desk.clear(); bar.current?.focus() }}>Close</Button>}
        </div>
      )}</div>
      {asksWhere && (
        <div className="lead__where">
          <Chip onClick={() => { void choose() }}>{folder === undefined ? 'Choose a repository' : <>In <b title={folder}>{folderName(folder)}</b></>}</Chip>
          {roomId === undefined && <Choice label="When to ask you" value={rule} onChange={setRule} options={ROOM_RULES.map((id) => ({ id, label: ROOM_RULE_WORDS[id] }))} />}
          {roomId === undefined && <small>{RULE_MEANS[rule]}</small>}
        </div>
      )}
      <PromptBar
        ref={bar} value={text} onChange={setText} onSend={() => { void send() }} placeholder={placeholder}
        sendLabel={place.level === 'screen' ? 'Send' : roomId === undefined ? 'Start' : 'Add'}
        attachments={files.list} onFiles={files.add} onRemoveAttachment={files.remove} pasteboard={pasteboard} onRefused={desk.say}
        onLead={() => setOpen((o) => !o)} leadOpen={open}
        thinking={thinking.length > 0} onStop={room !== undefined && place.level === 'room' && thinking.length > 0 ? () => { setText(thinking[thinking.length - 1]?.goal ?? ''); for (const d of thinking) desk.drop(d.id) } : undefined}
        awake={rooms.some((r) => r.team.some((s) => busyWith(r, s.agentId) !== undefined))}
      />
    </div>
  )
}
