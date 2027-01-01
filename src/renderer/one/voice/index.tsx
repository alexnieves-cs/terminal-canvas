import { useEffect, useMemo, useRef, useState } from 'react'
import type { QuickAnswer, QuickAsk, QuickView } from '@shared/voice'
import { themeAt } from '@renderer/eight/environment'
import type { OneEngine, Part, PartProps } from '../contract'
import { useFloor } from '../floor/use-floor'
import { roomNameFrom } from '../lead/desk'
import { deskFor, useDesk } from '../lead/desk-for'
import { useLikelyFolder } from '../lead/say'
import { unsentOf } from '../lead/unsent'
import { useRooms } from '../use-rooms'
import { setAway } from './away'
import { goesOn, quickView, versionOf } from './view'

/**
 * M1260. THIS WINDOW'S HALF OF THE MENU BAR PANEL. The panel has no rooms and no
 * agents of its own, so what it shows is told from here and what it asks for is
 * done here, by the same calls the prompt bar and the plan make. Draws nothing.
 */
const VoicePart: Part = (props) => {
  const { engine } = props
  const [watched, setWatched] = useState(false)
  const rooms = useRooms(engine.rooms)
  const desk = useDesk(deskFor(engine))
  // Not known until the rooms are read, and that is not the same as nothing.
  const going = rooms === null ? null : goesOn(rooms, desk.drafts)
  const [view, setView] = useState<QuickView | null>(null)
  // What was last on the panel. An ask is about that, so it is held against it.
  const said = useRef<QuickView | null>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => window.canvas.quick.onAsk(async (ask) => {
    if (ask.kind === 'watch') { setWatched(ask.on); return { ok: true, said: '' } }
    if (ask.kind === 'away') { setAway(ask.on); return { ok: true, said: '' } }
    return answer(latest.current, said.current, ask)
  }), [])
  const news = watched ? view : null
  useEffect(() => { said.current = news; void window.canvas.quick.news({ going, view: news }).catch(() => undefined) }, [going, news])
  // The window is going back to the current app: nothing here answers after this.
  useEffect(() => () => { setAway(false); void window.canvas.quick.news(null).catch(() => undefined) }, [])
  return watched ? <Watched key={engine.workspaceId} engine={engine} onView={setView} /> : null
}
export default VoicePart

/** Works out the view, and only while somebody looks: it reads every agent's state. */
function Watched({ engine, onView }: { engine: OneEngine; onView: (view: QuickView | null) => void }): null {
  const { rooms: floor, outside } = useFloor(engine)
  const desk = useDesk(deskFor(engine))
  const folder = useRepository(engine, desk.folder)
  const look = useLook()
  const view = useMemo(() => quickView({ floor, outside, desk, folder, ...look, titleOf: (id) => engine.workItems.find((w) => w.id === id)?.title }), [floor, outside, desk, folder, look, engine.workItems])
  const key = JSON.stringify(view)
  const latest = useRef(view)
  latest.current = view
  useEffect(() => { onView(latest.current) }, [key, onView])
  useEffect(() => () => onView(null), [onView])
  return null
}

/**
 * Where work was last begun, else where most of the canvas is. In that order: once agents are at work most of the canvas
 * is in their own copies, and a sentence sent into one of those would build on what another agent has not finished.
 */
function useRepository(engine: OneEngine, known: string | undefined): string | undefined {
  const guess = useLikelyFolder(engine, known === undefined)
  const [of, setOf] = useState<{ guess: string; root: string }>()
  useEffect(() => {
    if (guess === undefined) return undefined
    let gone = false
    void window.canvas.worktree.list().catch(() => []).then((all) => { if (!gone) setOf({ guess, root: all.find((w) => w.path === guess)?.root ?? guess }) })
    return () => { gone = true }
  }, [guess])
  return known ?? (of?.guess === guess ? of?.root : undefined)
}

function useLook(): { theme: 'light' | 'dark'; contrast: boolean } {
  const read = (): { theme: 'light' | 'dark'; contrast: boolean } => ({ theme: themeAt(null), contrast: document.documentElement.dataset['contrast'] === 'high' })
  const [look, setLook] = useState(read)
  useEffect(() => {
    const seen = new MutationObserver(() => setLook(read()))
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-contrast'] })
    return () => seen.disconnect()
  }, [])
  return look
}

const no = (reason: string): QuickAnswer => ({ ok: false, reason })

async function answer({ engine, go }: PartProps, seen: QuickView | null, ask: QuickAsk): Promise<QuickAnswer> {
  const desk = deskFor(engine)
  switch (ask.kind) {
    case 'say': {
      // The panel is a page: what it may start work in is a repository this window offered it, and no other path.
      if (seen?.folder?.path !== ask.folder) return no('The repository is another one now. Look which, and press Start again')
      const made = await desk.ask({ goal: ask.text, folder: ask.folder, rule: 'ask' })
      return made.ok ? { ok: true, said: `“${roomNameFrom(ask.text)}” has a room. I am reading the project, and the plan comes here for you to read` } : no(made.reason)
    }
    case 'hand':
      if (ask.text.trim() !== '') unsentOf(engine.workspaceId).back([ask.text], [])
      go({ level: 'floor' })
      return { ok: true, said: '' }
    case 'begin': {
      const draft = desk.get().drafts.find((d) => d.id === ask.draftId)
      if (draft === undefined) return no('That plan is not waiting any more')
      if (versionOf(draft) !== ask.version) return no('The plan has changed since you opened it. Read it again, then start it')
      const begun = await desk.begin(ask.draftId)
      return begun.ok ? { ok: true, said: 'It has started' } : no(begun.reason)
    }
    case 'go':
      go(ask.place)
      return { ok: true, said: '' }
  }
}
