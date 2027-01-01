import { useEffect, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import { Button, PromptBar, type PromptHandle } from '@renderer/eight'
import { readQuestion } from '@shared/answers'
import { QUICK_TEXT_MAX, type QuickAct, type QuickAnswer, type QuickAsk, type QuickBridge, type QuickLook, type QuickPanelState, type QuickTold, type QuickWait } from '@shared/voice'
import { Look, Told } from './Look'
import './panel.css'

/**
 * M1260. THE LEAD UNDER THE MENU BAR: say what you want done or ask how it goes,
 * read what waits for you and answer it, see what is going on. Small on purpose. Whatever needs more than a
 * glance opens in the app, at the place it is about.
 */
interface Said { words: string; trouble?: true; /** It came while the panel was away, so it is kept for the next time it opens. */ missed?: true | undefined }

/** M1261. What is open, as it was when it was opened. `turn` tells it from the same thing opened again. */
interface Open { w: QuickWait; door: string; turn: number; seen?: QuickLook; /** It stopped waiting since, or became something else. Never answered. */ stale?: true }

/** More than this is a list to read, and the app is where that is done. */
const WAITS = 4
const ROOMS = 5

export function QuickPanel({ bridge }: { bridge: QuickBridge }): JSX.Element {
  const [state, setState] = useState<QuickPanelState | null>(null)
  const [text, setText] = useState('')
  const [said, setSaid] = useState<Said | null>(null)
  /* What has been asked for and not answered yet. Starting a plan takes a while, and everything else goes on meanwhile. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const pending = useRef(new Set<string>())
  /** The plan that is being read. */
  const [reading, setReading] = useState<string | null>(null)
  /* M1261. The one thing that waits and is read here. Answers on their way and typed words are kept by the thing itself, so they outlive its card. */
  const [open, setOpen] = useState<Open | null>(null)
  const turns = useRef(0)
  const [deciding, setDeciding] = useState<Record<string, QuickAct | undefined>>({})
  const [words, setWords] = useState<Record<string, string | undefined>>({})
  const [told, setTold] = useState<(QuickTold & { missed?: true | undefined }) | null>(null)
  /** Words the app says are work and not a question. */
  const [work, setWork] = useState<string | null>(null)
  /* As they are now: an answer can take a minute, and what it finds then is not what was there when it was asked for. */
  const latest = useRef({ deciding, words })
  latest.current = { deciding, words }
  const bar = useRef<PromptHandle>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const shown = (): void => {
      // What was read last time is old. What came after the panel went is not.
      setSaid((was) => (was?.missed ? { ...was, missed: undefined } : null))
      // It may have moved since, and the key it came with runs out.
      setOpen((was) => (was?.seen !== undefined && latest.current.deciding[was.door] === undefined ? null : was))
      setTold((was) => (was?.missed ? { ...was, missed: undefined } : null))
      bar.current?.focus()
    }
    // The window has just gone away: that is the news, and not the last answer.
    let stayed = false
    const heard = (s: QuickPanelState): void => { if (s.stayed && !stayed) setSaid(null); stayed = s.stayed; setState(s) }
    const off = [bridge.onState(heard), bridge.onShown(shown)]
    void bridge.hello().then((s) => { setState((was) => was ?? s); bar.current?.focus() })
    return () => { for (const stop of off) stop() }
  }, [bridge])

  const view = state?.view ?? null
  useLayoutEffect(() => {
    if (view === null) return
    document.documentElement.dataset['theme'] = view.theme
    if (view.contrast) document.documentElement.dataset['contrast'] = 'high'
    else delete document.documentElement.dataset['contrast']
  }, [view])

  // The window is as tall as what is in it.
  useEffect(() => {
    const el = root.current
    if (el === null) return
    const seen = new ResizeObserver(() => bridge.size(Math.ceil(el.offsetHeight)))
    seen.observe(el)
    return () => seen.disconnect()
  }, [bridge])

  const close = (): void => {
    setReading(null)
    setOpen(null)
    // An empty sentence is none, and does not open the field the next time.
    setWords((now) => Object.fromEntries(Object.entries(now).filter(([, v]) => v !== '')))
    bar.current?.focus()
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (reading !== null || open !== null) close(); else if (told !== null) { setTold(null); bar.current?.focus() } else bridge.close()
  }
  // A button that went away with the keyboard on it leaves it nowhere, and then not even Escape is heard. This is also
  // the only way an answer that arrives moves the keyboard: by then somebody can be typing about another thing.
  useEffect(() => { if (document.activeElement === document.body) bar.current?.focus() })

  const ask = async (what: QuickAsk, name: string): Promise<QuickAnswer | null> => {
    if (pending.current.has(name)) return null
    pending.current.add(name)
    setBusy(new Set(pending.current))
    setSaid(null)
    try {
      const a = await bridge.ask(what)
      const missed = document.hidden || undefined
      setSaid(a.ok ? (a.said === '' ? null : { words: a.said, missed }) : { words: a.reason, trouble: true, missed })
      return a
    } catch (e) {
      setSaid({ words: e instanceof Error ? e.message : String(e), trouble: true })
      return null
    } finally { pending.current.delete(name); setBusy(new Set(pending.current)) }
  }

  const folder = view?.folder
  const opening = state === null || state.app !== 'here', stuck = state?.app === 'stuck'
  const tooLong = (): boolean => {
    if (text.length <= QUICK_TEXT_MAX) return false
    setSaid({ words: `Say it in under ${QUICK_TEXT_MAX} characters`, trouble: true })
    return true
  }
  // It does not know the names here, so the app reads it again, and work under “Ask” comes back unstarted.
  const asks = text.trim() !== '' && text !== work && readQuestion(text, [], { at: 0 }).kind !== 'work'
  const send = async (): Promise<void> => {
    if (tooLong()) return
    // Its first second: which repository is not known yet, and handing the words over would open the app for nothing.
    if (opening) { setSaid({ words: stuck ? 'Your rooms are not open, so nothing was started. Open Terminal Canvas and look there' : `Your rooms are still opening. Press ${asks ? 'Ask' : 'Start'} again in a moment` }); return }
    // Sent words stay until it is known that they arrived.
    const went = text
    const a = await ask({ kind: 'say', text: went, ...(folder === undefined ? {} : { folder: folder.path }), ...(asks ? { question: true as const } : {}) }, 'say')
    if (a?.ok === false && a.work) setWork(went)
    if (a?.ok !== true) return
    setText((now) => (now === went ? '' : now))
    setTold(a.told === undefined ? null : { ...a.told, missed: document.hidden || undefined })
    // It was asked for, so it is not left under something else.
    if (a.told !== undefined) setOpen((now) => (now !== null && latest.current.words[now.door] === undefined ? null : now))
  }
  const read = async (w: QuickWait): Promise<void> => {
    if (reading === w.id || (open !== null && open.door === w.decide)) { close(); return }
    setReading(w.decide === undefined ? w.id : null)
    const door = w.decide, turn = (turns.current += 1)
    setOpen(door === undefined ? null : { w, door, turn })
    if (door === undefined) return
    const a = await ask({ kind: 'look', id: door }, `look ${turn}`), seen = a?.ok === true ? a.look : undefined
    // By now it can be closed, or another one open: then this is about nothing that is on the screen.
    setOpen((now) => (now?.turn !== turn ? now : seen === undefined ? null : { ...now, seen }))
  }
  const decide = async ({ door, turn }: Open, key: string, act: QuickAct, sentence?: string): Promise<void> => {
    // One answer at a time for one thing: Accept and Send back are on the same card.
    if (deciding[door] !== undefined) return
    setDeciding((now) => ({ ...now, [door]: act }))
    const a = await ask({ kind: 'decide', key, act, ...(sentence === undefined ? {} : { words: sentence }) }, `decide ${door}`)
    setDeciding((now) => ({ ...now, [door]: undefined }))
    // A key is good once, so after a no it has to be read again. What was typed is kept for that.
    if (a?.ok === true) setWords((now) => ({ ...now, [door]: undefined }))
    setOpen((now) => (now?.turn === turn ? null : now))
  }
  const begin = async (w: QuickWait): Promise<void> => {
    if (w.plan === undefined) return
    if ((await ask({ kind: 'begin', draftId: w.plan.draftId, version: w.plan.version }, w.id))?.ok === true) setReading((now) => (now === w.id ? null : now))
  }
  const go = (place: QuickWait['place']): void => { void ask({ kind: 'go', place }, 'go') }

  const waits = view?.waits ?? [], all = view?.rooms ?? []
  // A room where everything stands still until you answer is above already.
  const rooms = all.filter((r) => r.working || !r.waits)
  // One thing is read at a time, and its answer has to fit under it: the rest waits below until it is closed.
  const only = open?.w, listed = only === undefined ? waits.slice(0, WAITS) : [only]
  const lost = open !== null && !opening && deciding[open.door] === undefined && !waits.some((w) => w.decide === open.door)
  // What stopped waiting is closed, and what comes back later is read again. With a sentence begun it stays, or the next letters would land in the prompt.
  useEffect(() => { if (lost) setOpen((now) => (now === null ? null : words[now.door] === undefined ? null : { ...now, stale: true })) }, [lost]) // eslint-disable-line react-hooks/exhaustive-deps
  const line: Said | null = said ?? (state?.stayed && only === undefined ? { words: 'The window is closed and your rooms go on working. I am up here when you want me' } : null)

  return (
    // Two boxes: the outer is as tall as the window, and the inner as tall as it would like the window to be.
    <main className="quick" tabIndex={-1} onKeyDown={onKeyDown}><div className="quick__all" ref={root}>
      <PromptBar
        ref={bar} value={text} onChange={setText} onSend={() => { void send() }} placeholder="Say what you want done, or ask how it goes"
        sendLabel={asks ? 'Ask' : !opening && folder === undefined ? 'Continue' : 'Start'} thinking={busy.has('say')} awake={rooms.some((r) => r.working)}
      />
      <p className="quick__where">
        {stuck ? <>The app has not opened its rooms<Button look="quiet" onClick={() => go({ level: 'floor' })}>Open Terminal Canvas</Button></>
          : opening ? 'Opening your rooms'
          : folder === undefined ? 'The app will ask which repository this is for'
            : <>Works in <b title={folder.path}>{folder.name}</b><Button look="quiet" onClick={() => { if (!tooLong()) void ask({ kind: 'hand', text }, 'say').then((a) => { if (a?.ok === true) setText('') }) }}>Somewhere else</Button></>}
      </p>
      {/* There before its words are, or a screen reader does not hear them arrive. */}
      <p className="quick__said" role={line?.trouble ? 'alert' : 'status'} data-trouble={line?.trouble}>{line?.words}</p>

      {/* Both at once would not fit, and a command is read before it is allowed. */}
      {told !== null && only !== undefined && <p className="quick__wait" role="status">The lead’s answer is here when you close this</p>}
      {told !== null && only === undefined && <Told told={told} onOpen={go} onClose={() => { setTold(null); bar.current?.focus() }} />}

      {listed.length > 0 && (
        <section aria-labelledby="quick-waits">
          <h2 id="quick-waits">{waits.length === 0 ? 'Nothing else needs you' : waits.length === 1 ? 'One thing needs you' : `${waits.length} things need you`}</h2>
          <ul className="quick__waits">
            {listed.map((w) => { const shown = reading === w.id || w === only; return (
              <li key={w.id}>
                <div className="quick__row">
                  <div><span>{w.room}</span><p>{w.line}</p></div>
                  {w.plan === undefined && w.decide === undefined
                    ? <Button onClick={() => go(w.place)} aria-label={`Open: ${w.line}`}>Open</Button>
                    : <Button aria-label={`${shown ? 'Close' : 'Read it'}: ${w.plan === undefined ? w.line : w.room}`} aria-expanded={shown} onClick={() => { void read(w) }}>{shown ? 'Close' : 'Read it'}</Button>}
                </div>
                {open !== null && w === only && (open.seen !== undefined
                  ? <Look
                      key={open.turn} look={open.seen} stale={open.stale === true} words={words[open.door]} sending={deciding[open.door]}
                      onWords={(now) => setWords((all) => ({ ...all, [open.door]: now }))} onAnswer={(act, sentence) => { if (open.seen !== undefined) void decide(open, open.seen.key, act, sentence) }} onOpen={() => go(w.place)}
                    />
                  : <p className="quick__wait" role="status">Reading how it is now</p>)}
                {w.plan !== undefined && reading === w.id && (
                  <div className="quick__plan">
                    <p>{w.plan.why}</p>
                    <ol>{w.plan.tasks.map((t, i) => <li key={i}><span>{t.title}</span><small>{t.checks.length === 0 ? 'No check yet' : `Checked by ${t.checks.join(', ')}`}</small></li>)}</ol>
                    {w.plan.not !== undefined && <p className="quick__not">{w.plan.not}</p>}
                    <div className="quick__acts">
                      {w.plan.not === undefined && <Button look="main" onClick={() => { void begin(w) }}>{busy.has(w.id) ? 'Starting' : 'Start it'}</Button>}
                      <Button look={w.plan.not === undefined ? 'soft' : 'main'} onClick={() => go(w.place)}>Change it in the app</Button>
                    </div>
                  </div>
                )}
              </li>
            ) })}
          </ul>
          {only === undefined && waits.length > WAITS && <Button look="quiet" onClick={() => go({ level: 'floor' })}>{`${waits.length - WAITS} more in the app`}</Button>}
        </section>
      )}

      {rooms.length > 0 && only === undefined && (
        <section aria-labelledby="quick-rooms">
          <h2 id="quick-rooms">What is going on</h2>
          <ul className="quick__rooms">
            {rooms.slice(0, ROOMS).map((r) => (
              <li key={r.id}><button type="button" onClick={() => go({ level: 'room', roomId: r.id })}><i data-on={r.working || undefined} aria-hidden="true" /><b>{r.name}</b><span>{r.line}</span></button></li>
            ))}
          </ul>
          {rooms.length > ROOMS && <Button look="quiet" onClick={() => go({ level: 'floor' })}>{`${rooms.length - ROOMS} more in the app`}</Button>}
        </section>
      )}
      {!opening && waits.length === 0 && all.length === 0 && <p className="quick__quiet">Nothing is going on yet.</p>}
    </div></main>
  )
}
