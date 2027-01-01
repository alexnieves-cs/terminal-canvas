import { useEffect, useRef, useState, useSyncExternalStore, type JSX } from 'react'
import { agentIdOf, busyWith, ROOM_RULE_WORDS, ROOM_RULES, type RoomRule } from '@shared/rooms'
import { appPasteboard, Button, Chip, Choice, PromptBar, type PromptHandle } from '@renderer/eight'
import type { PartProps } from '../contract'
import { useRooms } from '../use-rooms'
import { folderOf } from './desk'
import { deskFor, useDesk } from './desk-for'
import { LeadSheet } from './sheet'
import { tellAgent } from '../screen/tell'
import { useLikelyFolder } from './say'
import { unsentOf } from './unsent'
import { folderName, nowLine } from './words'
import { AnswerPanel } from '../answers/AnswerPanel'
import { askLead, readHere } from '../answers/ask-lead'
import { namesTyped } from '../answers/names'
import { answersOf, useAnswers } from '../answers/store'
import { useNews } from '../answers/use-news'
import { placeOf } from '../answers/words'
import './lead.css'

/**
 * M1132. The prompt bar and the lead, at every level. What a sentence does
 * depends on where you are: on the floor it starts a room, in a room it adds to
 * that room's plan, on a screen it goes to that agent and to nobody else. A
 * question is asked of the lead instead, and answered above the bar (M1232). The
 * bar says which, in its words and on its button.
 */
const pasteboard = typeof window === 'undefined' ? undefined : appPasteboard()

/** What is asked when files are sent without a word. Never put back in the bar: nobody wrote it. */
const ONLY_FILES = 'Do what the attached files ask for'
const RULE_MEANS: Record<RoomRule, string> = {
  ask: 'You read the plan before anything starts',
  'ask-risky': 'It starts once every task has a check, and asks you about anything risky',
  go: 'It starts once every task has a check, and accepts the work. What is risky or stuck still comes to you'
}

export default function LeadPart(props: PartProps): JSX.Element {
  return <Lead key={props.engine.workspaceId} {...props} />
}

function Lead({ engine, place, go }: PartProps): JSX.Element | null {
  const desk = deskFor(engine)
  const state = useDesk(desk)
  const rooms = useRooms(engine.rooms)
  const unsent = unsentOf(engine.workspaceId)
  const { text, files } = useSyncExternalStore(unsent.subscribe, unsent.get)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  const [rule, setRule] = useState<RoomRule>('ask')
  const [chosen, setChosen] = useState<string>()
  const [open, setOpen] = useState(false)
  const bar = useRef<PromptHandle>(null)
  const answers = answersOf(engine.workspaceId)
  const asked = useAnswers(answers)
  answers.travel.go = go
  /** Asked of the lead, or done with: what you chose for this sentence, over what it looks like. */
  const [as, setAs] = useState<{ what: 'ask' | 'do'; first: string }>()

  const teammates = engine.teammates ?? []
  const roomId = place.level === 'floor' ? undefined : place.roomId
  const room = rooms?.find((r) => r.id === roomId)
  const known = room === undefined ? undefined : state.folders[room.id] ?? folderOf(room, teammates)
  const guess = useLikelyFolder(engine, place.level !== 'screen' && known === undefined && chosen === undefined && state.folder === undefined)
  // A room that cannot say where it works is asked about: the folder of another one is not an answer.
  const folder = known ?? chosen ?? (room === undefined ? state.folder ?? guess : undefined)
  const roomsNow = rooms ?? []
  const now = nowLine(state, roomsNow, roomId, Date.now(), (id) => teammates.find((t) => `t:${t.id}` === id)?.name || 'an agent')
  const [, redraw] = useState(0)
  useEffect(() => {
    if (now?.until === undefined) return undefined
    const t = setTimeout(() => redraw((n) => n + 1), Math.max(0, now.until - Date.now()) + 50)
    return () => clearTimeout(t)
  }, [now?.until])
  const writing = text.trim() !== '' || files.length > 0
  // With files it is work, or something to show an agent: the lead reads no file.
  const question = files.length === 0 && writing && readHere(engine, place, text).kind !== 'work'
  // On a screen you are talking to that agent, and a question is most likely for it.
  // What you chose was for the question you had. One that begins otherwise is another question.
  const asking = question && ((as?.first === firstWord(text) ? as.what : undefined) ?? (place.level === 'screen' ? 'do' : 'ask')) === 'ask'
  // With nothing in the bar there is no sentence it was chosen for.
  useEffect(() => { if (text.trim() === '') setAs(undefined) }, [text])
  // Never over what went wrong, a plan on its way, an answer, or a sentence you are writing.
  const spoken = useNews(engine, place, open || (asked.open !== undefined && !asked.aside) || writing || (now !== null && now.undo === undefined))
  if (rooms === null) return null

  const seat = place.level === 'screen' ? room?.team.find((s) => s.panelId === place.panelId) : undefined
  const agent = place.level !== 'screen' ? undefined : teammates.find((t) => agentIdOf({ teammateId: t.id }) === seat?.agentId)?.name || 'this agent'
  const nameOf = (id: string): string => teammates.find((t) => `t:${t.id}` === id)?.name || 'an agent'
  const placeholder = agent !== undefined ? `Tell ${agent} something` : room !== undefined ? `Add something to “${room.name}”` : 'Say what you want done'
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

  const ask = (words: string): void => { setOpen(false); desk.clear(); void askLead(engine, place, words) }

  const send = async (): Promise<void> => {
    if (unsent.get().sending) return
    if (asking) { ask(text); unsent.sent(text, []); return }
    await work(text)
  }
  const work = async (text: string): Promise<void> => {
    if (unsent.get().sending) return
    unsent.sending(true)
    try {
      desk.clear()
      const brought = await unsent.ready()
      const lost = brought.find((a) => a.path === undefined)
      if (lost !== undefined) { desk.say(`“${lost.name}” ${lost.problem ?? 'could not be read'}. Take it off, or attach it again`); return }
      const paths = [...new Set(brought.flatMap((a) => a.path ?? []))]
      const words = text.trim()
      if (place.level === 'screen') {
        const told = await tellAgent(engine, place.panelId, paths.length === 0 ? words : [words, ...paths].join('\n').trim())
        // It keeps nothing it refused, so the words stay here.
        if (typeof told === 'object') { desk.say(`${agent === 'this agent' ? 'This agent' : agent} did not get that: ${told.refused}`); return }
      } else {
        const at = folder ?? await choose()
        if (at === undefined) return
        const r = await desk.ask({ goal: words === '' ? ONLY_FILES : words, folder: at, files: paths, ...(roomId === undefined ? { rule } : { roomId }) })
        if (!r.ok) { desk.say(r.reason); return }
        setOpen(false)
        if (here.current && place.level !== 'room') go({ level: 'room', roomId: r.value.roomId })
      }
      unsent.sent(text, brought)
    } catch (e) {
      desk.say(e instanceof Error ? e.message : String(e))
    } finally { unsent.sending(false) }
  }

  const names = namesTyped(engine, text, place, folder)
  const openName = (i: number): void => {
    const to = names[i]?.opens
    if (to === undefined) return
    if ('place' in to) { go(to.place); return }
    void window.canvas.editor.open({ path: to.file }).then((r) => { if (r.kind === 'refused') desk.say(r.reason) }, (e: unknown) => desk.say(e instanceof Error ? e.message : String(e)))
  }

  const doing = place.level === 'screen' ? `Tell ${agent}` : roomId === undefined ? 'Start it as work' : 'Add it as work'
  const asksWhere = writing && !asking && place.level !== 'screen' && (roomId === undefined || known === undefined)
  return (
    <div className="lead" data-level={place.level}>
      {open && <LeadSheet desk={desk} state={state} rooms={rooms} roomId={roomId} go={go} agentName={nameOf} onAsk={(q) => { ask(q); bar.current?.focus() }} onClose={() => setOpen(false)} />}
      {!open && <AnswerPanel engine={engine} place={place} go={go} onDone={() => bar.current?.focus()} onWork={place.level === 'screen' ? undefined : { label: roomId === undefined ? 'Start a task from this' : 'Add a task from this', run: (words) => { answers.open(undefined); unsent.back([words], []); setAs({ what: 'do', first: firstWord(words) }); bar.current?.focus() } }} />}
      {/* There before its words are, or a screen reader does not hear them arrive. */}
      <div className="lead__line" role={now?.trouble ? 'alert' : 'status'}>{spoken !== undefined ? (
        <div className="lead__now" data-spoken>
          <span key={spoken.news.text} title={spoken.news.text}>{spoken.news.text}</span>
          <Button look="quiet" onClick={() => { const to = spoken.news.from === undefined ? undefined : placeOf(spoken.news.from); spoken.told(); if (to !== undefined) go(to); else void askLead(engine, { level: 'floor' }, 'What is waiting for me?'); bar.current?.focus() }}>Show me</Button>
          <Button look="quiet" onClick={() => { spoken.told(); bar.current?.focus() }}>Not now</Button>
        </div>
      ) : !open && now !== null && (now.trouble || (asked.open === undefined && place.level !== 'screen' && !asksWhere && !question)) && (
        <div className="lead__now" data-trouble={now.trouble}>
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
      {question && <div className="answer-ask"><Choice look="sel" label="What to do with this" value={asking ? 'ask' : 'do'} onChange={(v) => { setAs({ what: v, first: firstWord(text) }); bar.current?.focus() }} options={[{ id: 'ask', label: 'Ask the lead' }, { id: 'do', label: doing }]} /></div>}
      <PromptBar
        ref={bar} value={text} onChange={unsent.write} onSend={() => { void send() }} placeholder={placeholder}
        sendLabel={asking ? 'Ask' : place.level === 'screen' ? 'Send' : roomId === undefined ? 'Start' : 'Add'}
        marks={names} onOpenMark={openName}
        attachments={files} onFiles={unsent.add} onRemoveAttachment={unsent.remove} pasteboard={pasteboard} onRefused={desk.say}
        onLead={() => { if (!open) answers.aside(true); setOpen((o) => !o) }} leadOpen={open}
        thinking={thinking.length > 0} onStop={room !== undefined && place.level === 'room' && thinking.length > 0 ? () => { unsent.back(thinking.flatMap((d) => (d.goal === ONLY_FILES ? [] : [d.goal])), thinking.flatMap((d) => d.files)); for (const d of thinking) desk.drop(d.id); bar.current?.focus() } : undefined}
        onLeave={asked.open === undefined || asked.aside || open ? undefined : () => { answers.open(undefined); bar.current?.focus() }}
        awake={rooms.some((r) => r.team.some((s) => busyWith(r, s.agentId) !== undefined))}
      />
    </div>
  )
}

const firstWord = (s: string): string => s.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
