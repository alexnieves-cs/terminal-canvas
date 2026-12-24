import { useEffect, useState, type JSX } from 'react'
import { Button } from '@renderer/eight'
import type { PairedPhone } from '@shared/phone-door'
import { SwitchLine } from '../settings/parts'
import { QrCode } from './QrCode'
import { usePhone } from './use-phone'
import './phone.css'

/**
 * M1311. Letting a phone in, at the Mac: turn it on, put the certificate on the
 * phone, show it a code, and take a phone out again.
 *
 * The certificate comes first because the code is no use before it: a phone that
 * does not trust the Mac shows a warning, and a person taught to press past that
 * warning would press past it on somebody else's page too.
 */
export function seen(at: number, now: number): string {
  const m = Math.floor(Math.max(0, now - at) / 60_000)
  if (m < 2) return 'here now'
  if (m < 60) return `last here ${m} minutes ago`
  const h = Math.floor(m / 60)
  if (h < 48) return h === 1 ? 'last here an hour ago' : `last here ${h} hours ago`
  return `last here ${Math.floor(h / 24)} days ago`
}
const left = (until: number, now: number): string => { const s = Math.max(0, Math.ceil((until - now) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

function Phone({ phone, now, remove, busy }: { phone: PairedPhone; now: number; remove: () => void; busy: boolean }): JSX.Element {
  return (
    <li>
      <div><b>{phone.name}</b><span>{seen(phone.seenAt, now)}</span></div>
      <Button disabled={busy} aria-label={`Remove ${phone.name}`} onClick={remove}>Remove</Button>
    </li>
  )
}

export function PhoneSettings(): JSX.Element | null {
  const { view, busy, wrong, act } = usePhone()
  const [now, setNow] = useState(Date.now)
  const [adding, setAdding] = useState(false)
  const [sure, setSure] = useState(false)
  const pairing = view?.pairing
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), pairing === undefined ? 20_000 : 1000)
    return () => clearInterval(timer)
  }, [pairing === undefined])
  // A code belongs to a screen somebody is looking at.
  useEffect(() => () => { void window.canvas.phone.act({ act: 'stop-pairing' }).catch(() => undefined) }, [])
  // The phone that was being added is in: its row is the answer.
  const count = view?.phones.length ?? 0
  // One that was in before and paired again is a new row in place of the old one, so the count alone would miss it.
  const newest = Math.max(0, ...(view?.phones.map((p) => p.pairedAt) ?? []))
  useEffect(() => { setAdding(false) }, [count, newest])
  if (view === null) return null

  const live = pairing !== undefined && pairing.expiresAt > now
  const steps = view.open && (adding || count === 0)
  const waiting = busy !== null
  return (
    <div className="phone-set">
      <SwitchLine title="Follow your rooms from a phone" on={view.on} disabled={waiting} problem={wrong}
        words={!view.on
          ? 'See your rooms, turn a request down and send work back, over your own network and never through the internet. Nothing listens until you turn it on.'
          : view.open ? `On, for this network only (${view.network}). It closes when you leave it or quit the app, and opens again when you are back.` : view.problem ?? 'Closed for now.'}
        onChange={(on) => { void act({ act: on ? 'turn-on' : 'turn-off' }) }} />
      {view.on && !view.open && <div className="phone-set__acts"><Button disabled={waiting} onClick={() => { void act({ act: 'turn-on' }) }}>Turn on here</Button></div>}

      {count > 0 && (
        <ul className="phone-set__phones" aria-label="Connected phones">
          {view.phones.map((p) => <Phone key={p.id} phone={p} now={now} busy={waiting} remove={() => { void act({ act: 'remove', id: p.id }) }} />)}
        </ul>
      )}
      {view.open && count > 0 && !adding && <div className="phone-set__acts"><Button onClick={() => setAdding(true)}>Add a phone</Button></div>}

      {steps && view.certificate !== undefined && (
        <ol className="phone-set__steps">
          <li>
            <h3>Let the phone recognise this Mac</h3>
            <p>Send this certificate to your phone with AirDrop. It is for {view.certificate.host} and no other site.</p>
            <div className="phone-set__acts">
              <Button look={live ? 'soft' : 'main'} disabled={waiting} onClick={() => { void act({ act: 'certificate', how: 'share' }) }}>Send the certificate</Button>
              <Button look="quiet" disabled={waiting} onClick={() => { void act({ act: 'certificate', how: 'show' }) }}>Show the file</Button>
            </div>
            <p>On an iPhone, open Settings and tap Profile Downloaded to install it. Then go to General, About, Certificate Trust Settings, and switch it on.</p>
            <p>On Android, press Show the file and send it to the phone. Then search the settings for “CA certificate” and install it there.</p>
            <details><summary>Check that it is the right one</summary><p>The phone shows these SHA-256 numbers under More Details. They must be the same.</p><code>{view.certificate.fingerprint}</code></details>
          </li>
          <li>
            <h3>Scan a code</h3>
            {live
              ? <div className="phone-set__code">
                  <QrCode text={pairing.link} label="The code to scan with the phone" />
                  <div><p>Scan it with the phone’s camera and open the page in its browser.</p><p>It works once. {left(pairing.expiresAt, now)} left.</p><Button onClick={() => { void act({ act: 'stop-pairing' }) }}>Hide the code</Button></div>
                </div>
              : <><p>It lets one phone in, once, within two minutes. Show it only to your own phone.</p>
                  <div className="phone-set__acts"><Button disabled={waiting} onClick={() => { void act({ act: 'pair' }) }}>Show a code</Button>{count > 0 && <Button look="quiet" onClick={() => setAdding(false)}>Not now</Button>}</div></>}
          </li>
        </ol>
      )}

      {view.certificate !== undefined && view.on && (
        <div className="phone-set__over">
          {sure
            ? <><p>Every phone is removed, and each needs the new certificate. Delete the old one on the phone too.</p><Button onClick={() => setSure(false)}>Keep it</Button><Button look="danger" disabled={waiting} onClick={() => { setSure(false); void act({ act: 'start-over' }) }}>Start over</Button></>
            : <Button look="quiet" onClick={() => setSure(true)}>Start over with a new certificate</Button>}
        </div>
      )}
    </div>
  )
}
