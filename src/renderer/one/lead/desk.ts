import { freshName, LEAD_GOAL_MAX, look, makeLeadMoves, openRoom, staffed, tasksOf, withTypedCheck, type Engines, type LeadAsk, type LeadFacts, type LeadHand, type LeadMove, type LeadPlan, type LeadPlanRequest, type LeadPlanResult, type NewTask, type Staffed, takesWork, whoGoesOn } from '@shared/lead'
import { type AgentId, handoverState, makeMove, newRoom, ROOM_NAME_MAX, ROOM_RULE_WORDS, undoMove, type Room, type RoomRule } from '@shared/rooms'
import type { PersistedTeammate } from '@shared/teammates'
import type { RoomsClient } from '@renderer/rooms/rooms-client'

/**
 * M1131. THE LEAD'S DESK: what it has been asked, the plan it has drafted, and
 * the one place in the window that carries out what it decides.
 *
 * `@shared/lead` decides and touches nothing. This saves the teammates, adds
 * the tasks and makes the moves, in that order, one thing at a time, so that
 * whatever stops halfway is finished by doing it again.
 *
 * **In a room that asks, nothing is made until you press Start.** The plan
 * waits here as a draft, kept in this window's storage, and the room's own
 * plan stays empty, so no runner can begin it. `begin` is the only way out of
 * a draft, and only `ask` skips it, in the two rules that say it may.
 *
 * No React and no `window` here, so `verify:one-lead` can walk it.
 */

export interface Draft {
  id: string
  roomId: string
  /** The person's words, as they were typed. */
  goal: string
  folder: string
  files: string[]
  state: 'thinking' | 'ready' | 'stopped'
  plan?: LeadPlan
  /** Why there is no plan, or why it could not be started. */
  problem?: string
  /** It would have started by itself, but another workspace was open. It does when this one is back. */
  held?: true
  /** It is being carried out: what is read now is what starts, so it cannot be changed. */
  starting?: true
  /** Its tasks may be on the board with no room that plans them: the room refused, and could not be read again to be sure. */
  added?: readonly string[]
  /** False: its tasks may start beside what is under way. */
  wait: boolean
  at: number
}

export interface DeskState {
  drafts: readonly Draft[]
  /** What only the person can put right, from the last look. */
  asks: readonly LeadAsk[]
  /** What the lead's own runs cost, by room, in dollars. A room that never said is absent. */
  costs: Readonly<Record<string, number>>
  /** The repository each room works in, as it was chosen. */
  folders: Readonly<Record<string, string>>
  /** Started a moment ago. The board is kept a little after the rooms are, and a window that closes between the two loses its tasks: these put them back. */
  begun: readonly Draft[]
  /** The folder last worked in: the next room starts from it. */
  folder?: string
  /** The last thing that went wrong, for the person to read. */
  problem?: string
}

export interface DeskDoors {
  rooms: RoomsClient
  /** Is this desk's workspace the open one? The board belongs to whichever is, and a plan can take minutes. */
  here: () => boolean | Promise<boolean>
  plan: (req: LeadPlanRequest) => Promise<LeadPlanResult>
  teammates: { list(): Promise<PersistedTeammate[]>; save(t: PersistedTeammate): Promise<unknown> }
  /** The repository a folder is an agent's copy of, or the folder itself. */
  repositoryOf: (folder: string) => Promise<string>
  /** What the agent programs here say about themselves. Asked for when a plan is, so that it is known by Start. */
  engines: () => Promise<Engines>
  /** Somebody was hired, so whoever holds the profiles reads them again. */
  rosterChanged?: () => unknown
  addTask: (task: NewTask) => void
  removeTask: (id: string) => { kind: 'ran' } | { kind: 'refused'; reason: string }
  /** The title of a task, for the planner to know what is planned already. */
  titleOf: (itemId: string) => string | undefined
  /** For a check: how long until the board has surely been kept. */
  keptMs?: number
  /** The room's own buttons: whoever is at it stops first, then the next begins. Null, or why not. */
  giveTo: (roomId: string, itemId: string, agent: AgentId) => Promise<string | null>
  unblock: (roomId: string, itemId: string) => Promise<string | null>
  limit: () => number
  store: { read(): string | null; write(text: string): void }
  now: () => number
  /** How long a press waits for main before it says so. */
  patience?: number
  newId: () => string
}

export interface Asked { goal: string; folder: string; /** Absent: a new room. */ roomId?: string; name?: string; rule?: RoomRule; files?: readonly string[] }

export type Said<T = undefined> = { ok: true; value: T } | { ok: false; reason: string }
const no = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })
const done: Said = { ok: true, value: undefined }

const NOTHING_KNOWN: Engines = { facts: [], optIn: false }
/** The programs answer in under a second when they answer. */
const ENGINES_MS = 5_000

/** One look makes one move. This many in a row and something is going round. */
const LOOKS_MAX = 24

/** A name never ends on a word that only leads to the next one. */
const ended = (s: string): string => s.replace(/[,;:]+$/, '').replace(/(?:[,;:]?\s+(?:and|or|but|the|a|an|to|of|for|in|on|with|so|that|when|from|by|as))+$/i, '')

/** A name for a room from the words that started it: the first line, to its first pause or cut at a word. */
export function roomNameFrom(goal: string): string {
  const first = (goal.trim().split('\n')[0] ?? '').replace(/[.:;,\s]+$/, '')
  if ([...first].length <= 40) return first
  // A full stop after two letters or fewer is an abbreviation's.
  const clause = ended(/^(.{12,40}?)(?:[,;:]|(?<=\p{L}{3})\.)\s/u.exec(first)?.[1] ?? '')
  if (clause.length >= 12) return clause
  const cut = ended([...first].slice(0, 41).join('').replace(/\s+\S*$/, ''))
  return (cut.length <= 40 && cut !== '' ? cut : [...first].slice(0, 40).join('')).slice(0, ROOM_NAME_MAX)
}

export const handOf = (t: PersistedTeammate, folder: string | undefined): LeadHand =>
  ({ teammateId: t.id, name: t.name.trim() === '' ? t.id : t.name, here: folder !== undefined && t.places.includes(folder) })

/** The folder a room works in, told from its agents: the one place all of its own may work. More than one, or none, and it is not known: a guess would put the work in somebody's other repository. */
export function folderOf(room: Room, teammates: readonly PersistedTeammate[]): string | undefined {
  const own = room.team.filter((s) => s.from === undefined).flatMap((s) => teammates.filter((t) => `t:${t.id}` === s.agentId))
  const shared = [...new Set(own[0]?.places ?? [])].filter((p) => own.every((t) => t.places.includes(p)))
  return shared.length === 1 ? shared[0] : undefined
}

export interface Desk {
  get(): DeskState
  subscribe(fn: () => void): () => void
  /** A sentence from the person: a room and a plan for it, or more for a room there is. Answers once the room is there; the plan follows. */
  ask(asked: Asked): Promise<Said<{ roomId: string; draftId: string }>>
  /** Ask for the plan again, with the same words. */
  again(draftId: string): void
  /** The person changed the plan. */
  edit(draftId: string, change: (plan: LeadPlan) => LeadPlan): void
  setWait(draftId: string, wait: boolean): void
  setCheck(draftId: string, command: string): Said
  /** Start it. */
  begin(draftId: string): Promise<Said>
  drop(draftId: string): void
  /** Look at the rooms and do what there is to do. */
  look(facts: (teammates: readonly PersistedTeammate[]) => LeadFacts): Promise<void>
  /** Take a move back, and with it the tasks it added that nobody has started. */
  undo(moveId: string): Promise<Said>
  /** Send a piece that waits for the person on its way, to this agent. */
  goOn(roomId: string, itemId: string, agent: AgentId): Promise<Said>
  /** What was in the way of finished work is put right: the app tries its step again. */
  unblock(roomId: string, itemId: string): Promise<Said>
  /** This workspace is open again, or for the first time: what was started just before it went may be missing from its board. */
  back(): void
  /** The person has read what went wrong. */
  clear(): void
  /** Something the window could not do for the person: said where the lead's own trouble is. */
  say(problem: string): void
  /** Resolves when nothing is being carried out. For a check. */
  idle(): Promise<unknown>
}

export function createDesk(doors: DeskDoors): Desk {
  let state: DeskState = load(doors.store)
  const listeners = new Set<() => void>()
  const set = (patch: Partial<DeskState>): void => {
    state = { ...state, ...patch }
    try { doors.store.write(JSON.stringify({ drafts: state.drafts, begun: state.begun, costs: state.costs, folders: state.folders, folder: state.folder })) } catch { /* full or refused: the draft lives as long as the window */ }
    for (const fn of [...listeners]) fn()
  }
  const draftOf = (id: string): Draft | undefined => state.drafts.find((d) => d.id === id)
  const patch = (id: string, p: Partial<Draft>): void => set({ drafts: state.drafts.map((d) => (d.id === id ? { ...d, ...p } : d)) })
  const roomOf = (id: string): Room | undefined => doors.rooms.get()?.find((r) => r.id === id)

  /** One thing at a time: a look that ran between an opening's teammates and its moves would hire a second team. */
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const mine = last.then(job)
    last = mine.catch(() => undefined)
    return mine
  }

  /**
   * A press on a piece of work. Not in turn: giving it on waits until the last agent has stopped, and the lead's other
   * work need not wait for that. Pressed again for the same agent meanwhile, it is the same press. What went wrong names the
   * task, and goes with that task's next press or once it has gone on: another may be under way.
   */
  const pressing = new Map<string, Promise<Said>>()
  const failed = new Map<string, string>()
  const title = (itemId: string, why: string): string => { const name = doors.titleOf(itemId); return name === undefined ? why : `“${name}”: ${why}` }
  /** Main may never answer. Then the button comes back and says so; the press itself goes on, and a second one joins it. */
  const patient = (itemId: string, act: Promise<Said>): Promise<Said> => new Promise((settled) => {
    let told: string | undefined
    const timer = setTimeout(() => {
      told = title(itemId, SLOW)
      failed.set(itemId, told)
      set({ problem: told })
      settled(no(SLOW))
    }, doors.patience ?? PATIENCE_MS)
    void act.then((r) => {
      clearTimeout(timer)
      if (told !== undefined && r.ok && failed.get(itemId) === told) { failed.delete(itemId); if (state.problem === told) set({ problem: undefined }) }
      settled(r)
    })
  })
  const press = (itemId: string, key: string, act: () => Promise<string | null>): Promise<Said> => {
    const going = pressing.get(key)
    if (going !== undefined) return patient(itemId, going)
    if (state.problem !== undefined && state.problem === failed.get(itemId)) set({ problem: undefined })
    failed.delete(itemId)
    const mine = (async (): Promise<Said> => {
      let why: string | null
      try { why = await doors.here() ? await act() : AWAY } catch (e) { why = e instanceof Error ? e.message : String(e) }
      if (why === null) return done
      const problem = title(itemId, why)
      failed.set(itemId, problem)
      set({ problem })
      return no(why)
    })().finally(() => { pressing.delete(key) })
    pressing.set(key, mine)
    return patient(itemId, mine)
  }

  /** A task that went on by another way, or is over, has no trouble left to tell of. */
  const settle = (): void => {
    for (const [itemId, said] of failed) {
      const room = doors.rooms.get()?.find((r) => r.plan.some((w) => w.itemId === itemId))
      const s = handoverState(room?.handovers.find((h) => h.itemId === itemId))
      if (room !== undefined && (s.stuck || s.blocked !== undefined)) continue
      failed.delete(itemId)
      if (state.problem === said) set({ problem: undefined })
    }
  }

  /** The rooms say this plan was started. */
  const started = (draftId: string): boolean => (doors.rooms.get() ?? []).some((r) => r.moves.some((m) => m.id === `lead/${draftId}/plan`))
  /** Its tasks the room still plans and the board does not have. */
  const putBack = (d: Draft): void => {
    const room = roomOf(d.roomId)
    if (room === undefined || d.plan === undefined) return
    for (const t of tasksOf(room, d.plan, { draftId: d.id, words: d.goal, files: d.files })) {
      if (room.plan.some((w) => w.itemId === t.id) && doors.titleOf(t.id) === undefined) doors.addTask(t)
    }
  }
  const finish = (d: Draft): Said => {
    set({ drafts: state.drafts.filter((x) => x.id !== d.id), begun: [...state.begun.filter((x) => x.id !== d.id), { ...d, starting: undefined, at: doors.now() }], problem: undefined })
    forgetSoon()
    return done
  }
  let returned = true
  /** Once the board has been kept, a task that is missing from it is one you deleted. Without a clock, a quiet room would remember it until you did, and put it back. */
  function forgetSoon(): void {
    if (state.begun.length === 0) return
    const timer: unknown = setTimeout(() => {
      void inTurn(async () => { if (!returned && await doors.here()) set({ begun: state.begun.filter((d) => doors.now() - d.at < BOARD_KEPT_MS) }) }).catch(() => undefined)
    }, doors.keptMs ?? BOARD_KEPT_MS + 500)
    // In a check this would hold node open.
    ;(timer as { unref?: () => void }).unref?.()
  }

  /** What is not known in time is not waited for: the agents run on what they would have. */
  const engines = (): Promise<Engines> => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<Engines>((r) => { timer = setTimeout(() => r(NOTHING_KNOWN), doors.patience ?? ENGINES_MS) })
    return Promise.race([doors.engines().catch(() => NOTHING_KNOWN), late]).finally(() => clearTimeout(timer))
  }

  /** One that had a profile is read again first, so what you changed a moment ago stays, and your choice comes before the lead's: then its move, one of `plain`, says nothing of it. */
  async function saveMates(join: Staffed, plain: readonly LeadMove[]): Promise<LeadMove[]> {
    const yours = new Set<string>()
    for (const t of join.made) await doors.teammates.save(t)
    for (const t of join.known) {
      const now = (await doors.teammates.list()).find((x) => x.id === t.id)
      if (now?.engine !== undefined) yours.add(`t:${t.id}`)
      else if (now !== undefined) await doors.teammates.save({ ...now, engine: t.engine })
    }
    if (join.made.length + join.known.length > 0) await doors.rosterChanged?.()
    return join.moves.map((m, i) => (m.act.kind === 'hire' && yours.has(m.act.agentId) ? plain[i] as LeadMove : m))
  }
  /** They did not join after all, so what was chosen for that goes too. */
  async function unchoose(join: Staffed): Promise<void> {
    if (join.known.length === 0) return
    try {
      for (const t of join.known) {
        const now = (await doors.teammates.list()).find((x) => x.id === t.id)
        if (now?.engine?.by === 'lead' && now.engine.at === t.engine?.at) await doors.teammates.save({ ...now, engine: undefined })
      }
      await doors.rosterChanged?.()
    } catch { /* Its own page says what it runs on and why, and can put it back. */ }
  }

  async function think(draftId: string): Promise<void> {
    const d = draftOf(draftId)
    if (d === undefined) return
    const room = roomOf(d.roomId)
    // A plan that is still waiting for Start counts: the two would be the same work twice.
    const planned = [...(room?.plan ?? []).flatMap((w) => doors.titleOf(w.itemId) ?? []), ...state.drafts.flatMap((o) => (o.roomId === d.roomId && o.id !== d.id ? o.plan?.tasks.map((t) => t.title) ?? [] : []))]
    const about = room === undefined || planned.length === 0 ? '' : `The goal: ${room.goal}. Already planned: ${planned.join('; ')}`
    let answer: LeadPlanResult
    try { answer = await doors.plan({ goal: d.goal, cwd: d.folder, ...(about === '' ? {} : { about }) }) } catch (e) { answer = { kind: 'refused', reason: e instanceof Error ? e.message : String(e) } }
    const cost = answer.kind === 'plan' ? answer.plan.costUsd : answer.costUsd
    // Paid for, whether or not the draft is still wanted.
    if (cost !== undefined) set({ costs: { ...state.costs, [d.roomId]: (state.costs[d.roomId] ?? 0) + cost } })
    if (draftOf(draftId) === undefined) return
    if (answer.kind === 'refused') { patch(draftId, { state: 'stopped', problem: answer.reason }); return }
    patch(draftId, { state: 'ready', plan: answer.plan, problem: undefined })
    if (answer.plan.tasks.every((t) => t.checks.length > 0)) await start(draftId, true)
  }

  const mayAlone = (draftId: string): string | null => {
    const room = roomOf(draftOf(draftId)?.roomId ?? '')
    return started(draftId) ? null : room?.rule === undefined || room.rule === 'ask' ? 'This room asks first' : room.stopped !== undefined ? 'You stopped this room' : null
  }

  /** `alone`: nobody pressed Start. The rule is read when its turn comes, because it may have been changed since the plan was asked for. */
  function start(draftId: string, alone: boolean): Promise<Said> {
    return inTurn(async () => {
      if (alone) {
        const why = mayAlone(draftId)
        if (why !== null) return no(why)
      }
      if (draftOf(draftId) === undefined) return no('There is no plan to start')
      patch(draftId, { starting: true })
      try { return await carryOut(draftId, alone) } catch (e) {
        const reason = e instanceof Error ? e.message : String(e)
        if (draftOf(draftId) !== undefined) patch(draftId, { problem: reason })
        return no(reason)
      } finally { if (draftOf(draftId) !== undefined) patch(draftId, { starting: undefined }) }
    })
  }

  async function carryOut(draftId: string, alone: boolean): Promise<Said> {
    const d = draftOf(draftId)
    if (d?.plan === undefined) return no('There is no plan to start')
    // First: nothing that is read below may be as old as this wait.
    const on = await engines(), why = alone ? mayAlone(draftId) : null
    if (why !== null) return no(why)
    const away = (): Said => { if (alone) patch(draftId, { held: true }); return no(AWAY) }
    if (!await doors.here()) return away()
    const plan = d.plan
    const stop = (reason: string): Said => { patch(draftId, { problem: reason, held: undefined }); return no(reason) }
    if (started(draftId)) { putBack(d); return finish(d) }
    let teammates: PersistedTeammate[]
    try { teammates = await doors.teammates.list() } catch (e) { return stop(`The agent profiles could not be read: ${e instanceof Error ? e.message : String(e)}`) }
    const opening = openRoom(doors.rooms.get() ?? [], plan, {
      roomId: d.roomId, words: d.goal, draftId, folder: d.folder, roster: teammates.map((t) => handOf(t, d.folder)), limit: doors.limit(), files: d.files, wait: d.wait
    })
    if (!opening.ok) return stop(opening.reason)
    const join = staffed(doors.rooms.get() ?? [], teammates, opening.value, plan.tasks, on, doors.now())
    let moves: readonly LeadMove[]
    try { moves = await saveMates(join, opening.value.moves) } catch (e) { await unchoose(join); return stop(`An agent could not be saved: ${e instanceof Error ? e.message : String(e)}`) }
    if (!await doors.here()) { await unchoose(join); return away() }
    for (const t of opening.value.tasks) doors.addTask(t)
    const changed = await doors.rooms.change((rooms) => makeLeadMoves(rooms, moves, doors.now()))
    if (!changed.ok) {
      // It may have been kept and only the answer lost. Until that is known the tasks stay: starting again finishes them.
      try { await doors.rooms.load() } catch { patch(draftId, { added: [...new Set([...(d.added ?? []), ...opening.value.tasks.map((t) => t.id)])] }); return stop(changed.reason) }
      if (started(draftId)) return finish(d)
      // Nothing in the room names them, so nobody would ever do them.
      if (await doors.here()) for (const t of opening.value.tasks) doors.removeTask(t.id)
      await unchoose(join)
      return stop(changed.reason)
    }
    // Put on the board by a start that failed, and taken out of the plan since.
    const planned = new Set(opening.value.tasks.map((t) => t.id))
    for (const id of d.added ?? []) if (!planned.has(id)) doors.removeTask(id)
    return finish(d)
  }

  return {
    get: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },

    async ask(asked) {
      const goal = asked.goal.trim()
      if (goal === '') return no('Say what you want done first. A sentence is enough')
      if (goal.length > LEAD_GOAL_MAX) return no(`Say it in under ${LEAD_GOAL_MAX} characters`)
      // Here, because every way to ask comes through here, and the folder kept from last time may be a copy from before this was so.
      const own = await doors.repositoryOf(asked.folder).catch(() => asked.folder)
      // A room that was opened in a copy has its agents there: it goes on where it is.
      const folder = asked.roomId === undefined ? own : asked.folder
      const at = doors.now(), draftId = doors.newId()
      let roomId = asked.roomId
      if (roomId === undefined) {
        const id = doors.newId(), rule = asked.rule ?? 'ask'
        const made = await inTurn(() => doors.rooms.change((rooms) => {
          const room = newRoom({ id, name: asked.name ?? roomNameFrom(goal), goal, at })
          if (!room.ok) return room
          const all = [...rooms, room.value]
          return rule === 'ask' ? { ok: true, value: all } : makeMove(all, { kind: 'rule', roomId: id, rule }, { id: `${id}/rule`, at, by: 'you', why: `You chose ${ROOM_RULE_WORDS[rule]}` })
        }))
        if (!made.ok) return made
        roomId = id
      } else if (roomOf(roomId) === undefined) return no('That room is not here')
      set({ drafts: [...state.drafts, { id: draftId, roomId, goal, folder, files: [...(asked.files ?? [])], state: 'thinking', wait: true, at }], folder: own, folders: { ...state.folders, [roomId]: folder }, problem: undefined })
      void engines()
      void think(draftId)
      return { ok: true, value: { roomId, draftId } }
    },
    again(draftId) {
      if (draftOf(draftId)?.state === 'thinking' || draftOf(draftId)?.starting) return
      patch(draftId, { state: 'thinking', plan: undefined, problem: undefined })
      void think(draftId)
    },
    edit(draftId, change) {
      const d = draftOf(draftId), plan = d?.plan
      if (plan !== undefined && !d?.starting) patch(draftId, { plan: tidy(change(plan)), problem: undefined })
    },
    setWait: (draftId, wait) => { if (!draftOf(draftId)?.starting) patch(draftId, { wait }) },
    setCheck(draftId, command) {
      const plan = draftOf(draftId)?.plan
      if (plan === undefined) return no('There is no plan yet')
      if (draftOf(draftId)?.starting) return no('It is starting')
      const r = withTypedCheck(plan, command)
      if (r.kind === 'refused') return no(r.reason)
      patch(draftId, { plan: r.plan, problem: undefined })
      return done
    },
    begin: (draftId) => start(draftId, false),
    drop(draftId) {
      const d = draftOf(draftId)
      if (d === undefined || d.starting) return
      set({ drafts: state.drafts.filter((x) => x.id !== draftId) })
      const ids = d.added
      if (ids === undefined) return
      // Unless the room took it after all: then they are its work, and Undo is how to take it back.
      void inTurn(async () => { await doors.rooms.load(); if (!started(draftId) && await doors.here()) for (const id of ids) doors.removeTask(id) })
        .catch((e: unknown) => set({ problem: `Its tasks may still be on the board: ${e instanceof Error ? e.message : String(e)}` }))
    },

    look: (factsOf) => inTurn(async () => {
      if (doors.rooms.get() === null || !await doors.here()) return
      settle()
      if (returned) { returned = false; for (const d of state.begun) putBack(d); if (state.begun.length > 0) set({ begun: state.begun.map((d) => ({ ...d, at: doors.now() })) }); forgetSoon() }
      else if (state.begun.some((d) => doors.now() - d.at > BOARD_KEPT_MS)) set({ begun: state.begun.filter((d) => doors.now() - d.at <= BOARD_KEPT_MS) })
      if (state.drafts.some((d) => roomOf(d.roomId) === undefined)) set({ drafts: state.drafts.filter((d) => roomOf(d.roomId) !== undefined) })
      const held = state.drafts.filter((d) => d.plan !== undefined && (d.held || started(d.id)))
      // Not waited for: it takes its own turn, after this one.
      for (const d of held) { patch(d.id, { held: undefined }); void start(d.id, true) }
      let on: Engines | undefined
      for (let i = 0; i < LOOKS_MAX; i += 1) {
        const teammates = await doors.teammates.list()
        if (!await doors.here()) return
        const rooms = doors.rooms.get() ?? []
        const facts = factsOf(teammates)
        const seen = look(rooms, facts)
        if (JSON.stringify(seen.asks) !== JSON.stringify(state.asks)) set({ asks: seen.asks })
        if (state.problem?.startsWith(LOOK_FAILED)) set({ problem: undefined })
        const { move, teammate } = seen
        if (move === undefined) return
        // Asked once, and then it looks again: you may have stopped the room, or brought somebody in, while the programs answered.
        if (move.act.kind === 'hire' && on === undefined) { on = await engines(); continue }
        const named = teammate === undefined ? [] : [{ ...teammate, name: teammates.some((t) => t.name === teammate.name) ? freshName(teammates.map((t) => t.name)) : teammate.name }]
        const join = staffed(rooms, teammates, { teammates: named, moves: [move] }, [], on ?? NOTHING_KNOWN, doors.now())
        let does: readonly LeadMove[]
        try { does = await saveMates(join, [move]) } catch (e) { await unchoose(join); throw e }
        const made = await doors.rooms.change((now) => makeLeadMoves(now, does, doors.now()))
        // The rooms moved on under it. Whatever changed them brings the next look.
        if (!made.ok) {
          // It may have been kept and only the answer lost.
          if (join.known.length > 0) await doors.rooms.load()
          if (!(doors.rooms.get() ?? []).some((r) => r.moves.some((m) => m.id === move.id))) await unchoose(join)
          return
        }
      }
      set({ problem: 'The lead stopped, because it kept changing the same rooms' })
    }).catch((e: unknown) => set({ problem: `${LOOK_FAILED}: ${e instanceof Error ? e.message : String(e)}` })),

    undo: (moveId) => inTurn(async () => {
      const no = (reason: string): Said => { set({ problem: reason }); return { ok: false, reason } }
      if (!await doors.here()) return no(AWAY)
      const move = doors.rooms.get()?.flatMap((r) => r.moves).find((m) => m.id === moveId)
      if (move === undefined) return no('That move is not here any more')
      const undone = await doors.rooms.change((rooms) => undoMove(rooms, moveId, { at: doors.now(), by: 'you' }))
      if (!undone.ok) {
        // It may have been kept and only the answer lost.
        try { await doors.rooms.load() } catch { return no(undone.reason) }
        if (doors.rooms.get()?.flatMap((r) => r.moves).find((m) => m.id === moveId)?.undone === undefined || move.undone !== undefined) return no(undone.reason)
      }
      if (state.problem !== undefined) set({ problem: undefined })
      if (move.by !== 'lead' || move.kind !== 'plan') return done
      if (!await doors.here()) return no('It is taken back, but its tasks stay on the board: another workspace was opened')
      // Only what THIS move put on the board. One that will not go is said: it is no longer in the room, and still a task.
      const kept = move.changes.flatMap((c) => (c.part === 'plan' && c.before === undefined ? [doors.removeTask(c.key)] : [])).filter((r) => r.kind === 'refused')
      return kept.length === 0 ? done : no(`It is taken back, but ${kept.length === 1 ? 'one task stays' : `${kept.length} tasks stay`} on the board: ${(kept[0] as { reason: string }).reason}`)
    }),
    goOn: (roomId, itemId, agent) => press(itemId, `${itemId}/${agent}`, async () => {
      const room = roomOf(roomId)
      // It has it already: the first press was done before the button went.
      if (handoverState(room?.handovers.find((h) => h.itemId === itemId)).agent === agent) return null
      const mates = new Set((await doors.teammates.list()).map((t) => t.id))
      // Somebody else would get it now than the one the button named.
      return room === undefined || whoGoesOn(room, itemId, (a) => takesWork(a, (id) => mates.has(id))) !== agent ? 'The room has moved on. Look again' : doors.giveTo(roomId, itemId, agent)
    }),
    unblock: (roomId, itemId) => press(itemId, `${itemId}/`, () => doors.unblock(roomId, itemId)),
    back: () => { returned = true },
    clear: () => { if (state.problem !== undefined) set({ problem: undefined }) },
    say: (problem) => set({ problem }),
    idle: () => last
  }
}

/** After an edit: nothing waits for a task that went, for itself, or for one that comes later. */
function tidy(plan: LeadPlan): LeadPlan {
  const before = new Set<string>()
  return { ...plan, tasks: plan.tasks.filter((t) => t.title.trim() !== '').map((t) => { const after = t.after.filter((x) => before.has(x)); before.add(t.id); return { ...t, after } }) }
}

/** The board is written shortly after it changes. By now it has been. */
const BOARD_KEPT_MS = 10_000
const LOOK_FAILED = 'The lead could not look at the rooms'
const PATIENCE_MS = 45_000
const SLOW = 'The app has not answered yet. It may still go on, so look before you press again'
const AWAY = 'Another workspace is open. Go back to this one first'

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const strings = (v: Record<string, unknown>): Record<string, string> => Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'))
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')
/** A plan with a piece missing is not a shorter plan: it is none, and is asked for again. */
function keptPlan(v: unknown): LeadPlan | undefined {
  if (!isRecord(v) || typeof v.why !== 'string' || !texts(v.notes) || !isRecord(v.scripts) || !Array.isArray(v.tasks) || v.tasks.length === 0) return undefined
  const whole = v.tasks.every((t) => isRecord(t) && [t.id, t.title, t.detail, t.done].every((x) => typeof x === 'string') && texts(t.after) && texts(t.checks))
  if (!whole) return undefined
  return { why: v.why, notes: v.notes, scripts: strings(v.scripts), tasks: v.tasks as LeadPlan['tasks'], from: v.from === 'planner' ? 'planner' : 'words', ...(typeof v.costUsd === 'number' ? { costUsd: v.costUsd } : {}) }
}

/** What was kept, field by field. A plan that was still being thought about when the window closed is not coming: it says so, and asking again is one press. */
function load(store: DeskDoors['store']): DeskState {
  const none: DeskState = { drafts: [], asks: [], costs: {}, folders: {}, begun: [] }
  try {
    const raw = JSON.parse(store.read() ?? '{}') as { drafts?: unknown; costs?: unknown; folders?: unknown; begun?: unknown }
    const read = (list: unknown): Draft[] => (Array.isArray(list) ? list as Partial<Draft>[] : []).flatMap((d): Draft[] => {
      if (typeof d?.id !== 'string' || typeof d.roomId !== 'string' || typeof d.goal !== 'string' || typeof d.folder !== 'string') return []
      const plan = keptPlan(d.plan)
      const base = { id: d.id, roomId: d.roomId, goal: d.goal, folder: d.folder, files: Array.isArray(d.files) ? d.files.filter((f) => typeof f === 'string') : [], wait: d.wait !== false, ...(texts(d.added) ? { added: d.added } : {}), at: typeof d.at === 'number' ? d.at : 0 }
      return [plan === undefined ? { ...base, state: 'stopped', problem: typeof d.problem === 'string' ? d.problem : 'The window closed before the plan was ready' } : { ...base, state: 'ready', plan, ...(d.held === true ? { held: true } : {}) }]
    })
    const drafts = read(raw.drafts), begun = read(raw.begun).filter((d) => d.plan !== undefined)
    const costs = typeof raw.costs === 'object' && raw.costs !== null ? Object.fromEntries(Object.entries(raw.costs).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] >= 0)) : {}
    const folders = isRecord(raw.folders) ? strings(raw.folders) : {}
    const folder = (raw as { folder?: unknown }).folder
    return { ...none, drafts, begun, costs, folders, ...(typeof folder === 'string' && folder !== '' ? { folder } : {}) }
  } catch { return none }
}
