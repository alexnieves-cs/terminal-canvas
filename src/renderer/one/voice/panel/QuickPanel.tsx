import { useEffect, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { Button, PromptBar, type PromptHandle } from '@renderer/eight'
import { readQuestion } from '@shared/answers'
import { QUICK_TEXT_MAX, type QuickAct, type QuickAnswer, type QuickAsk, type QuickBridge, type QuickLook, type QuickPanelState, type QuickTold, type QuickWait } from '@shared/voice'
import { joined } from '@shared/voice-speech'
import { hush, readyToSpeak, speak } from './aloud'
import { Look, Told } from './Look'
import { Setup } from './Setup'
import { useTalk } from './use-talk'
import './panel.css'

/**
 * M1260. THE LEAD UNDER THE MENU BAR: say what you want done or ask how it goes,
 * read what waits for you and answer it, see what is going on. Small on purpose. Whatever needs more than a
 * glance opens in the app, at the place it is about.
 */
interface Said { words: string; /** For whoever listens to the screen: what was written down. */ heard?: string | undefined; /** Seen and not read aloud: with the microphone open that would be written down too. */ hint?: string | undefined; trouble?: true; /** The system's settings are where it is put right. */ mic?: true | undefined; /** It came while the panel was away, so it is kept for the next time it opens. */ missed?: true | undefined }

/** M1261. What is open, as it was when it was opened. `turn` tells it from the same thing opened again. */
interface Open { w: QuickWait; door: string; turn: number; seen?: QuickLook; /** It stopped waiting since, or became something else. Never answered. */ stale?: true }

/** The prompt, as a place for words that are spoken. Any other is a thing at the door. */
const SAY = 'say'
/** A press of the microphone shorter than this was not meant as a hold. */
const TAP_MS = 350
/** Space is held this long before it is the microphone. */
const SPACE_MS = 220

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
  const latest = useRef({ deciding, words, open, text })
  latest.current = { deciding, words, open, text }
  /* M1262. Talking. `base` is what stood in the field when it began, and what is heard goes after it. */
  const [setup, setSetup] = useState(false)
  const base = useRef('')
  /** They began to talk while what stands in the prompt was on its way: what they say goes after it, and stays when it goes. */
  const after = useRef(false)
  const space = useRef<ReturnType<typeof setTimeout> | 'held' | null>(null)
  const into = (where: string, whole: string): void => { if (where === SAY) setText(whole); else setWords((now) => ({ ...now, [where]: whole })) }
  const talk = useTalk(bridge, {
    words: (where, said) => into(where, joined(base.current, said)),
    end: (where, { text: said, trouble, fix, short, long }) => {
      if (fix === 'model') { explain(); return }
      // What was written down before it went wrong is kept: it was said.
      if (said === '' && trouble === undefined && short === undefined) into(where, base.current)
      if (trouble !== undefined) setSaid({ words: trouble, trouble: true, mic: fix === 'mic' || undefined })
      else if (short === true) setSaid({ words: 'Hold it for as long as you talk' })
      else if (said === '') setSaid({ words: 'I heard nothing. Look whether the right microphone is chosen in the sound settings' })
      else if (where !== SAY && latest.current.open?.stale === true) setSaid({ heard: said, words: 'It is written down. What it is about has changed, so read that again first' })
      else setSaid({ heard: said, words: `${long === true ? 'One minute is the most at once, so it stopped there. ' : ''}${where === SAY ? 'Read it, then press Enter' : 'Read it, then press Send it back'}` })
      // Enter sends it, once it has been seen.
      if (where === SAY) bar.current?.focus()
    }
  })
  const talking = talk.stage !== 'off'
  const listening = useRef(talking)
  listening.current = talking
  const explain = (): void => { setSetup(true); if (state?.voice.model.state !== 'getting') setSaid({ words: 'Talking needs a download first. What and why is below' }) }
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
    const off = [bridge.onState(heard), bridge.onShown(shown), bridge.onGone(() => { gone.current() })]
    readyToSpeak()
    void bridge.hello().then((s) => { setState((was) => was ?? s); bar.current?.focus() })
    return () => { for (const stop of off) stop() }
  }, [bridge])

  const gone = useRef(() => {})
  gone.current = () => { letSpace(); talk.drop(); hush() }
  const letSpace = (): void => { if (space.current !== null && space.current !== 'held') clearTimeout(space.current); space.current = null }
  const talkInto = (where: string, before: string): void => {
    hush()
    if (state?.voice.model.state !== 'ready') { explain(); return }
    setSaid(null)
    base.current = before
    if (where === SAY && pending.current.has('say')) after.current = true
    talk.start(where)
  }
  /* Held, it listens while it is down. Pressed for a moment, it goes on until it is pressed again, for whoever cannot hold. */
  const mic = (where: string, before: string): { label: string; onPointerDown: (e: PointerEvent<HTMLButtonElement>) => void; onClick: (e: MouseEvent<HTMLButtonElement>) => void } => ({
    label: 'Talk: hold, or press once',
    onPointerDown: (e) => {
      if (e.button !== 0) return
      // The keyboard stays in the field, where Enter sends.
      e.preventDefault()
      if (talking) { talk.stop(); return }
      const at = Date.now()
      const up = (): void => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (Date.now() - at > TAP_MS) talk.stop() }
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
      talkInto(where, before)
    },
    // By the keyboard or an assistive tool: on, and off again.
    onClick: (e) => { if (e.detail !== 0) return; if (talking) talk.stop(); else talkInto(where, before) }
  })
  /* Space in an empty prompt is no letter anybody wants, so held down it is the microphone. */
  const keyDown = (e: KeyboardEvent): void => {
    // What is being said is thrown away, and the same press closes nothing else.
    if (e.key === 'Escape' && talking) { e.preventDefault(); e.stopPropagation(); talk.drop(); into(talk.into ?? SAY, base.current); return }
    // Somebody who types fast has the next letter down before Space is up.
    if (e.key !== ' ' && space.current !== 'held') letSpace()
    if (e.key !== ' ' || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    // Let go of somewhere else, as over the system's own question, so nothing was heard of it.
    if (space.current === 'held' && !e.repeat && !talking) space.current = null
    if (space.current === null && (talking || text !== '' || state?.voice === undefined || !(e.target instanceof HTMLTextAreaElement) || e.target.id === 'quick-back')) return
    e.preventDefault()
    e.stopPropagation()
    if (space.current === null && !e.repeat) space.current = setTimeout(() => { if (latest.current.text !== '') { space.current = null; return } space.current = 'held'; talkInto(SAY, '') }, SPACE_MS)
  }
  const keyUp = (e: KeyboardEvent): void => {
    if (e.key !== ' ' || space.current === null) return
    const held = space.current === 'held'
    letSpace()
    if (held) talk.stop()
  }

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
    hush()
    if (reading !== null || open !== null) close(); else if (told !== null) { setTold(null); bar.current?.focus() } else bridge.close()
  }
  // A button that went away with the keyboard on it leaves it nowhere, and then not even Escape is heard. An answer that
  // arrives moves the keyboard in no other way: by then somebody can be typing about another thing.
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
    // Nothing goes before all of it is there to be read.
    if (talking) return
    hush()
    setSetup(false)
    if (tooLong()) return
    // Its first second: which repository is not known yet, and handing the words over would open the app for nothing.
    if (opening) { setSaid({ words: stuck ? 'Your rooms are not open, so nothing was started. Open Terminal Canvas and look there' : `Your rooms are still opening. Press ${asks ? 'Ask' : 'Start'} again in a moment` }); return }
    // Sent words stay until it is known that they arrived.
    // The one before it is still on its way.
    if (pending.current.has('say')) return
    const went = text
    after.current = false
    const a = await ask({ kind: 'say', text: went, ...(folder === undefined ? {} : { folder: folder.path }), ...(asks ? { question: true as const } : {}) }, 'say')
    if (a?.ok === false && a.work) setWork(went)
    if (a?.ok !== true) return
    const rest = (now: string): string => (now === went ? '' : after.current && now.startsWith(went) ? now.slice(went.length).trimStart() : now)
    base.current = rest(base.current)
    setText(rest)
    // It was asked for, so it is not left under something else. Under a sentence that has been begun it waits, and is not seen yet.
    const under = latest.current.open !== null && latest.current.words[latest.current.open.door] !== undefined
    setTold(a.told === undefined ? null : { ...a.told, missed: document.hidden || under || undefined })
    if (a.told === undefined) return
    if (!under) setOpen(null)
    // Never into an open microphone, which would write it down.
    if (state?.voice.aloud === true && !document.hidden && !listening.current) speak(a.told.said)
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
  // The sentence it goes into has gone, and with it the button that would stop it.
  useEffect(() => { if (talk.into !== null && talk.into !== SAY && talk.into !== open?.door) talk.drop(); else if (talk.into !== null && talk.into !== SAY && open?.stale === true) talk.stop() })
  const unread = told?.missed === true && only === undefined
  useEffect(() => { if (unread && !document.hidden) setTold((now) => (now === null ? null : { ...now, missed: undefined })) }, [unread])
  const ear: Said | null = talk.stage === 'open' ? { words: 'Listening', hint: '. Let go when you have said it, or press again' } : talk.stage === 'writing' ? { words: talk.long ? 'One minute is the most at once. Writing down the last of it' : 'Writing down the last of it' } : talk.stage === 'opening' ? { words: 'Opening the microphone' } : null
  const line: Said | null = ear ?? said ?? (state?.stayed && only === undefined ? { words: 'The window is closed and your rooms go on working. I am up here when you want me' } : null)

  return (
    // Two boxes: the outer is as tall as the window, and the inner as tall as it would like the window to be.
    <main className="quick" tabIndex={-1} onKeyDown={onKeyDown} onKeyDownCapture={keyDown} onKeyUpCapture={keyUp} data-listening={talk.stage === 'open' || undefined}><div className="quick__all" ref={root}>
      <PromptBar
        ref={bar} value={text} onChange={(now) => { if (!talking) setText(now) }} onSend={() => { void send() }} placeholder={state?.voice.model.state === 'ready' ? 'Type, or hold Space and talk' : 'Say what you want done, or ask how it goes'}
        onSpeak={() => undefined} speak={mic(SAY, text)} listening={talk.stage === 'open'}
        sendLabel={asks ? 'Ask' : !opening && folder === undefined ? 'Continue' : 'Start'} thinking={busy.has('say')} awake={rooms.some((r) => r.working)}
      />
      <p className="quick__where">
        {stuck ? <>The app has not opened its rooms<Button look="quiet" onClick={() => go({ level: 'floor' })}>Open Terminal Canvas</Button></>
          : opening ? 'Opening your rooms'
          : folder === undefined ? 'The app will ask which repository this is for'
            : <>Works in <b title={folder.path}>{folder.name}</b><Button look="quiet" onClick={() => { if (!tooLong()) void ask({ kind: 'hand', text }, 'say').then((a) => { if (a?.ok === true) setText('') }) }}>Somewhere else</Button></>}
      </p>
      {/* There before its words are, or a screen reader does not hear them arrive. */}
      <p className="quick__said" role={line?.trouble ? 'alert' : 'status'} data-trouble={line?.trouble}>{line?.heard !== undefined && <span className="quick__heard">{`${line.heard} `}</span>}{line?.words}{line?.hint !== undefined && <span aria-hidden="true">{line.hint}</span>}{line?.mic === true && <Button look="quiet" onClick={() => bridge.voice('mic')}>Open System Settings</Button>}</p>

      {setup && state !== null && <Setup model={state.voice.model} onAct={(act) => { setSaid(null); bridge.voice(act) }} onClose={() => { setSetup(false); setSaid(null); bar.current?.focus() }} />}

      {/* Both at once would not fit, and a command is read before it is allowed. */}
      <p className="quick__wait" role="status">{told !== null && only !== undefined ? 'The lead’s answer is here when you close this' : null}</p>
      {told !== null && only === undefined && <Told told={told} onOpen={go} onClose={() => { hush(); setTold(null); bar.current?.focus() }} />}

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
                      speak={mic(open.door, words[open.door] ?? '')} talking={talk.into === open.door ? talk.stage : 'off'} onQuiet={() => { talk.drop(); into(open.door, base.current); return base.current }}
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
