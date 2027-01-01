import { useEffect, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import { Button, PromptBar, type PromptHandle } from '@renderer/eight'
import { QUICK_TEXT_MAX, type QuickAsk, type QuickBridge, type QuickPanelState, type QuickWait } from '@shared/voice'
import './panel.css'

/**
 * M1260. THE LEAD UNDER THE MENU BAR: say what you want done, read what waits
 * for you, see what is going on. Small on purpose. Whatever needs more than a
 * glance opens in the app, at the place it is about.
 */
interface Said { words: string; trouble?: true; /** It came while the panel was away, so it is kept for the next time it opens. */ missed?: true | undefined }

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
  const [reading, setReading] = useState<string | null>(null)
  const bar = useRef<PromptHandle>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const shown = (): void => {
      // What was read last time is old. What came after the panel went is not.
      setSaid((was) => (was?.missed ? { ...was, missed: undefined } : null))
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

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (reading !== null) { setReading(null); bar.current?.focus() } else bridge.close()
  }
  // A button that went away with the keyboard on it leaves it nowhere, and then not even Escape is heard.
  useEffect(() => { if (document.activeElement === document.body) bar.current?.focus() })

  const ask = async (what: QuickAsk, name: string): Promise<boolean> => {
    if (pending.current.has(name)) return false
    pending.current.add(name)
    setBusy(new Set(pending.current))
    setSaid(null)
    try {
      const a = await bridge.ask(what)
      const missed = document.hidden || undefined
      setSaid(a.ok ? (a.said === '' ? null : { words: a.said, missed }) : { words: a.reason, trouble: true, missed })
      return a.ok
    } catch (e) {
      setSaid({ words: e instanceof Error ? e.message : String(e), trouble: true })
      return false
    } finally { pending.current.delete(name); setBusy(new Set(pending.current)) }
  }

  const folder = view?.folder
  const opening = state === null || state.app !== 'here', stuck = state?.app === 'stuck'
  const tooLong = (): boolean => {
    if (text.length <= QUICK_TEXT_MAX) return false
    setSaid({ words: `Say it in under ${QUICK_TEXT_MAX} characters`, trouble: true })
    return true
  }
  const send = async (): Promise<void> => {
    if (tooLong()) return
    // Its first second: which repository is not known yet, and handing the words over would open the app for nothing.
    if (opening) { setSaid({ words: stuck ? 'Your rooms are not open, so nothing was started. Open Terminal Canvas and look there' : 'Your rooms are still opening. Press Start once it says where the work goes' }); return }
    // Sent words stay until it is known that they arrived.
    const went = text
    if (await ask(folder === undefined ? { kind: 'hand', text: went } : { kind: 'say', text: went, folder: folder.path }, 'say')) setText((now) => (now === went ? '' : now))
  }
  const begin = async (w: QuickWait): Promise<void> => {
    if (w.plan === undefined) return
    if (await ask({ kind: 'begin', draftId: w.plan.draftId, version: w.plan.version }, w.id)) { setReading(null); bar.current?.focus() }
  }
  const go = (place: QuickWait['place']): void => { void ask({ kind: 'go', place }, 'go') }

  const waits = view?.waits ?? [], all = view?.rooms ?? []
  // A room where everything stands still until you answer is above already.
  const rooms = all.filter((r) => r.working || !r.waits)
  const line: Said | null = said ?? (state?.stayed ? { words: 'The window is closed and your rooms go on working. I am up here when you want me' } : null)

  return (
    // Two boxes: the outer is as tall as the window, and the inner as tall as it would like the window to be.
    <main className="quick" tabIndex={-1} onKeyDown={onKeyDown}><div className="quick__all" ref={root}>
      <PromptBar
        ref={bar} value={text} onChange={setText} onSend={() => { void send() }} placeholder="Say what you want done"
        sendLabel={!opening && folder === undefined ? 'Continue' : 'Start'} thinking={busy.has('say')} awake={rooms.some((r) => r.working)}
      />
      <p className="quick__where">
        {stuck ? <>The app has not opened its rooms<Button look="quiet" onClick={() => go({ level: 'floor' })}>Open Terminal Canvas</Button></>
          : opening ? 'Opening your rooms'
          : folder === undefined ? 'The app will ask which repository this is for'
            : <>Works in <b title={folder.path}>{folder.name}</b><Button look="quiet" onClick={() => { if (!tooLong()) void ask({ kind: 'hand', text }, 'say').then((ok) => { if (ok) setText('') }) }}>Somewhere else</Button></>}
      </p>
      {/* There before its words are, or a screen reader does not hear them arrive. */}
      <p className="quick__said" role={line?.trouble ? 'alert' : 'status'} data-trouble={line?.trouble}>{line?.words}</p>

      {waits.length > 0 && (
        <section aria-labelledby="quick-waits">
          <h2 id="quick-waits">{waits.length === 1 ? 'One thing needs you' : `${waits.length} things need you`}</h2>
          <ul className="quick__waits">
            {waits.slice(0, WAITS).map((w) => (
              <li key={w.id}>
                <div className="quick__row">
                  <div><span>{w.room}</span><p>{w.line}</p></div>
                  {w.plan === undefined
                    ? <Button onClick={() => go(w.place)} aria-label={`Open: ${w.line}`}>Open</Button>
                    : <Button aria-label={`${reading === w.id ? 'Close' : 'Read it'}: ${w.room}`} aria-expanded={reading === w.id} onClick={() => setReading(reading === w.id ? null : w.id)}>{reading === w.id ? 'Close' : 'Read it'}</Button>}
                </div>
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
            ))}
          </ul>
          {waits.length > WAITS && <Button look="quiet" onClick={() => go({ level: 'floor' })}>{`${waits.length - WAITS} more in the app`}</Button>}
        </section>
      )}

      {rooms.length > 0 && (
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
