import { useCallback, useEffect, useRef, useState, type JSX, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Button, Chip, IconButton } from '@renderer/eight'
import type { DecideItem } from '@shared/decide'
import type { PhoneHome, PhoneRoom } from '@shared/phone-page'
import { home, known, leave, pair } from './door'
import { Item, Next } from './Item'
import { ago, KIND, opens, PAIR_WRONG, roomLine, taskLine, taskMark, things } from './words'
import './page.css'

/**
 * M1311. The page on the phone: what waits for the person, the rooms, and one
 * thing at a time with its answer (`Item.tsx`).
 *
 * It asks again every few seconds while it is on screen, and stops when it is
 * not. What it shows may be old, so it always says when the Mac last answered.
 */
const EVERY_MS = 4000
const PAGE = document.querySelector<HTMLMetaElement>('meta[name="page"]')?.content ?? ''
const MAC = location.hostname.replace(/\.local$/, '')

/** Taken out of the address before anything else: a code left in it would be in the history, and in a screenshot. */
const code = /^#pair=([A-Za-z0-9_-]{1,64})$/.exec(location.hash)?.[1] ?? null
if (location.hash !== '') history.replaceState(null, '', '/')

const Mark = (): JSX.Element => <img className="mark" src="/icon.svg" alt="" width={56} height={56} />
const Back = (): JSX.Element => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5" /></svg>

const Door = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }): JSX.Element => (
  <main className="door"><div className="door__say"><Mark /><h1>{title}</h1>{children}</div>{action}</main>
)

function Connect({ code: offered, onIn }: { code: string; onIn: () => void }): JSX.Element {
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState<string | null>(null)
  /** The code is no good any more: pressing again could not help. */
  const [spent, setSpent] = useState(false)
  const go = async (): Promise<void> => {
    setBusy(true)
    const r = await pair(offered)
    setBusy(false)
    if (r.kind === 'ok') return onIn()
    setSpent(r.kind === 'refused')
    setWrong(r.kind === 'refused' ? PAIR_WRONG[r.error] ?? 'The Mac refused. Show a new code there and scan it.' : `No answer from ${MAC}. Check that this phone is on the same Wi-Fi and the Mac is awake, then try again.`)
  }
  return (
    <Door title={`Connect to ${MAC}`} action={spent ? undefined : <Button look="main" big disabled={busy} onClick={() => { void go() }}>{busy ? 'Connecting' : 'Connect this phone'}</Button>}>
      {wrong === null
        ? <p>You will see its rooms and what waits for you there. This phone cannot type to an agent, start one, or open a file.</p>
        : <p role="alert" className="wrong">{wrong}</p>}
    </Door>
  )
}

const Dots = ({ room }: { room: PhoneRoom }): JSX.Element => (
  <span className="dots" aria-hidden="true">{room.tasks.slice(0, 24).map((t, i) => <i key={i} data-mark={taskMark(t)} data-full={t.stage === 'accepted' || undefined} />)}</span>
)

/** Something that waits, as a row. What can only be answered on the Mac says so and is not a button that leads nowhere. */
function Waits({ item, open }: { item: DecideItem; open: (id: string) => void }): JSX.Element {
  const inside = <><span className="wait__kind"><i aria-hidden="true" />{KIND[item.kind]}{item.room === undefined ? '' : ` in ${item.room.name}`}</span><b>{item.title}</b><span className={item.kind === 'request' ? 'wait__why wait__code' : 'wait__why'}>{item.why}</span></>
  return <li>{opens(item) ? <button type="button" className="wait" onClick={() => open(item.id)}><span>{inside}</span><Next /></button> : <div className="wait"><span>{inside}</span></div>}</li>
}

function Rooms({ data, open, openItem }: { data: PhoneHome; open: (id: string) => void; openItem: (id: string) => void }): JSX.Element {
  const items = data.items ?? []
  return (
    <main>
      <h1 className="hello">{data.items === undefined ? 'Your rooms' : items.length > 0 ? things(items.length) : 'Nothing waits for you'}</h1>
      {items.length > 0 && <ul className="waits">{items.map((i) => <Waits key={i.id} item={i} open={openItem} />)}</ul>}
      {data.rooms.length === 0 ? <p className="quiet">No rooms yet. Start one on the Mac and it shows here.</p> : items.length > 0 && <h2 className="over">Rooms</h2>}
      <ul className="rooms">
        {data.rooms.map((r) => {
          const waiting = items.filter((i) => i.room?.id === r.id).length
          return (
            <li key={r.id}>
              <button type="button" className="room" onClick={() => open(r.id)}>
                <span className="room__top"><b>{r.name}</b>{waiting > 0 && <Chip mark="need">{waiting === 1 ? '1 waits' : `${waiting} wait`}</Chip>}<Next /></span>
                <span className="room__goal">{r.goal}</span>
                {r.tasks.length > 0 && <Dots room={r} />}
                <span className="room__line">{r.state ?? roomLine(r)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </main>
  )
}

const Room = ({ room, items, openItem }: { room: PhoneRoom; items: readonly DecideItem[]; openItem: (id: string) => void }): JSX.Element => (
  <main>
    <h1 className="hello">{room.name}</h1>
    <p className="goal">{room.goal}</p>
    <p className="quiet">{roomLine(room)}</p>
    {items.length > 0 && <ul className="waits">{items.map((i) => <Waits key={i.id} item={i} open={openItem} />)}</ul>}
    {room.tasks.length > 0 && <ul className="tasks">
      {room.tasks.map((t, i) => (
        <li key={i} data-mark={taskMark(t)}>
          <i aria-hidden="true" /><div><b>{t.title}</b><span>{taskLine(t)}</span></div>
        </li>
      ))}
    </ul>}
  </main>
)

type Where = { room: string } | { item: DecideItem } | null

function App(): JSX.Element {
  const [offer, setOffer] = useState(code)
  const [paired, setPaired] = useState(known)
  /** It was in, and the Mac no longer knows it. */
  const [lost, setLost] = useState(false)
  const [data, setData] = useState<PhoneHome | null>(null)
  const [answered, setAnswered] = useState<number | null>(null)
  const [silent, setSilent] = useState(false)
  const [now, setNow] = useState(Date.now)
  /** Where the person is, the innermost last. The phone's own Back takes one off. */
  const [path, setPath] = useState<NonNullable<Where>[]>([])
  const at: Where = path.at(-1) ?? null
  const [leaving, setLeaving] = useState<'ask' | 'busy' | 'failed' | null>(null)
  const inside = paired && offer === null
  const asking = useRef(false)

  const lose = useCallback(() => { setPaired(false); setLost(true); setData(null); setPath([]) }, [])
  const look = useCallback(async () => {
    if (asking.current) return
    asking.current = true
    const r = await home()
    asking.current = false
    setNow(Date.now())
    if (r.kind === 'unpaired') lose()
    else if (r.kind === 'ok') {
      // This page is from before the Mac's app was updated. Once: a page that still differs after loading again would load for ever.
      if (r.value.page !== PAGE && sessionStorage.getItem('tc-again') !== r.value.page) { sessionStorage.setItem('tc-again', r.value.page); location.reload(); return }
      setData(r.value); setAnswered(Date.now()); setSilent(false)
    } else setSilent(true)
  }, [lose])

  useEffect(() => {
    if (!inside) return undefined
    const tick = (): void => { if (document.visibilityState === 'visible') void look() }
    tick()
    const timer = setInterval(tick, EVERY_MS)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [inside, look])

  // The phone's own Back goes from a thing to the room it is in, and to the rooms, not out of the page.
  useEffect(() => {
    const onPop = (): void => { setPath((p) => p.slice(0, -1)); setLeaving(null) }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])
  const go = (to: NonNullable<Where>): void => { history.pushState(null, ''); setPath((p) => [...p, to]); scrollTo(0, 0) }
  const open = (id: string): void => go({ room: id })
  const openItem = (id: string): void => { const item = data?.items?.find((i) => i.id === id); if (item !== undefined) go({ item }) }

  if (offer !== null) return <Connect code={offer} onIn={() => { setOffer(null); setPaired(true); setLost(false) }} />
  if (!paired) {
    return (
      <Door title="This phone is not connected">
        {lost && <p>The Mac does not know this phone any more. It was removed there, or this browser forgot.</p>}
        <p>On the Mac, open Settings, then Phone, and show a code. Scan it with this phone’s camera.</p>
      </Door>
    )
  }
  if (data === null) {
    return (
      <Door title={silent ? `No answer from ${MAC}` : `Asking ${MAC}`} action={silent ? <Button look="main" big onClick={() => { void look() }}>Try again</Button> : undefined}>
        {silent && <p>It may be asleep, on another network, or have this turned off. This page keeps trying.</p>}
      </Door>
    )
  }
  const room = at !== null && 'room' in at ? data.rooms.find((r) => r.id === at.room) : undefined
  const out = async (): Promise<void> => {
    setLeaving('busy')
    const r = await leave()
    if (r.kind === 'ok' || r.kind === 'unpaired') { setLeaving(null); setData(null); setPaired(false) } else setLeaving('failed')
  }
  return (
    <div className="app">
      <header>
        {at === null ? <img src="/icon.svg" alt="" width={32} height={32} /> : <IconButton label="Back" onClick={() => history.back()}><Back /></IconButton>}
        <span className="mac">{data.mac}</span>
      </header>
      {/* The words change under a finger otherwise; read out once when they do. */}
      <div role="status">
        {silent && <p className="note">No answer from the Mac. It may be asleep or on another network. This is from {ago(answered ?? now, now)}.</p>}
        {!silent && data.closed !== undefined && <p className="note">{data.closed} These rooms are as they were last saved.</p>}
      </div>
      {at === null ? <Rooms data={data} open={open} openItem={openItem} />
        : 'item' in at ? <Item key={at.item.id} item={at.item} onDone={() => { void look() }} onUnpaired={lose} />
          : room === undefined ? <main><h1 className="hello">This room is gone</h1><p className="quiet">It was closed on the Mac, or another workspace is open there.</p></main>
            : <Room room={room} items={(data.items ?? []).filter((i) => i.room?.id === room.id)} openItem={openItem} />}
      {at === null && (
        <footer ref={(el) => { if (leaving !== null) el?.scrollIntoView({ block: 'end' }) }}>
          {leaving === null
            ? <Button look="quiet" onClick={() => setLeaving('ask')}>Disconnect this phone</Button>
            : <><p>{leaving === 'failed' ? 'The Mac did not answer, so this phone is still connected. Remove it there instead.' : 'You will need a new code to connect again.'}</p>
                <div className="pair"><Button big onClick={() => setLeaving(null)}>Stay connected</Button><Button look="danger" big disabled={leaving === 'busy'} onClick={() => { void out() }}>Disconnect</Button></div></>}
        </footer>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
