/**
 * M702. The Kits review sheet: every kit main found, and for the one in focus
 * what it is in plain words: what it takes and sends, what it asks for, its
 * commands, and what it can't do. Turn on and Keep off are the person's one
 * switch (kits:set); Add panel puts a panel of an on kit on the canvas.
 * Reached from the palette ("Kits…") and from `tc kit on <name>`, which only
 * opens this sheet. Screen space, like the palette: never inside `.world`.
 */
import { useEffect, useRef, useState, type JSX } from 'react'
import { ASK_WORDS, reachOf, type KitAsk } from '@shared/studio/kit-manifest'
import type { KitRow } from '@shared/panel-kits'
import { addKitPanel, closeKitsSheet, kitsStore, setKitOn, useKits, wireKits } from './kit-store'

/** Devices this build never hands to a kit frame (kit-host.ts KIT_FRAME_ALLOW). */
const NOT_GRANTED: ReadonlySet<KitAsk> = new Set<KitAsk>(['camera', 'microphone'])

export function askWords(ask: KitAsk): string {
  return NOT_GRANTED.has(ask) ? `${ASK_WORDS[ask]} Not granted in this version of the app: the panel runs without it.` : ASK_WORDS[ask]
}

function KitDetail({ row, onSaid }: { row: KitRow; onSaid: (s: string) => void }): JSX.Element {
  const kit = row.kit
  const [busy, setBusy] = useState(false)
  if (kit === null) {
    return (
      <div className="kits-sheet__detail" data-kits-detail={row.name}>
        <p className="kits-sheet__lead">{row.name} can't be turned on.</p>
        <ul className="kits-sheet__list kits-sheet__list--problems">{row.errors.map((e) => <li key={e}>{e}</li>)}</ul>
      </div>
    )
  }
  const reach = reachOf(kit)
  const ins = Object.entries(kit.inputs)
  const outs = Object.entries(kit.outputs)
  const flip = (on: boolean): void => {
    setBusy(true)
    void setKitOn(row.name, on).then((r) => {
      setBusy(false)
      onSaid(r.ok ? (on ? `${kit.title} is on.` : `${kit.title} is off.`) : r.reason)
    })
  }
  return (
    <div className="kits-sheet__detail" data-kits-detail={row.name}>
      {kit.description === undefined ? null : <p className="kits-sheet__lead">{kit.description}</p>}
      <dl className="kits-sheet__facts">
        <div><dt>Takes</dt><dd>{ins.length === 0 ? 'nothing' : ins.map(([n, t]) => `${n} (${t})`).join(', ')}</dd></div>
        <div><dt>Sends</dt><dd>{outs.length === 0 ? 'nothing' : outs.map(([n, t]) => `${n} (${t})`).join(', ')}</dd></div>
        <div><dt>Commands</dt><dd className="kits-sheet__mono">{kit.verbs.length === 0 ? 'none' : kit.verbs.map((v) => `tc ${v.replace('.', ' ')}`).join(', ')}</dd></div>
      </dl>
      <h4 className="kits-sheet__head">It can</h4>
      <ul className="kits-sheet__list">{reach.can.map((c) => <li key={c}>{c}</li>)}</ul>
      <h4 className="kits-sheet__head">It asks for</h4>
      <ul className="kits-sheet__list" data-kits-asks="">{kit.asks.length === 0 ? <li>Nothing beyond its own panel.</li> : kit.asks.map((a) => <li key={a}>{askWords(a)}</li>)}</ul>
      <h4 className="kits-sheet__head">It can't</h4>
      <ul className="kits-sheet__list">{reach.cant.map((c) => <li key={c}>{c}</li>)}</ul>
      {row.errors.length > 0 ? (
        <>
          <h4 className="kits-sheet__head">Why it can't be turned on</h4>
          <ul className="kits-sheet__list kits-sheet__list--problems">{row.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </>
      ) : null}
      <div className="kits-sheet__verbs">
        {row.on ? (
          <>
            <button type="button" className="strip__pill strip__pill--primary" data-kits-add={row.name}
              onClick={() => { const r = addKitPanel(row.name); onSaid(r.kind === 'ok' ? `Added ${r.id}.` : r.reason); if (r.kind === 'ok') closeKitsSheet() }}>Add panel</button>
            <button type="button" className="strip__pill" data-kits-off={row.name} disabled={busy} onClick={() => flip(false)}>Turn off</button>
          </>
        ) : (
          <>
            <button type="button" className="strip__pill strip__pill--primary" data-kits-on={row.name} disabled={busy || row.errors.length > 0} onClick={() => flip(true)}>Turn on</button>
            <button type="button" className="strip__pill" data-kits-keep-off={row.name} onClick={() => onSaid(`${kit.title} stays off.`)}>Keep off</button>
          </>
        )}
      </div>
    </div>
  )
}

export function KitsSheet(): JSX.Element | null {
  const kits = useKits()
  const [said, setSaid] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => { wireKits() }, [])
  useEffect(() => { if (kits.sheet.open) { setSaid(null); ref.current?.focus() } }, [kits.sheet.open])
  // Escape closes the sheet wherever focus is: it can open from the socket
  // (tc kit on) while focus sits on the canvas. Capture, so the canvas's own
  // Escape does not also act behind the scrim.
  useEffect(() => {
    if (!kits.sheet.open) return
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeKitsSheet() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [kits.sheet.open])
  if (!kits.sheet.open) return null
  const focus = kits.sheet.focus ?? kits.rows[0]?.name ?? null
  const pick = (name: string): void => kitsStore.set((s) => ({ ...s, sheet: { ...s.sheet, focus: name } }))
  return (
    <>
      <div className="kits-sheet__scrim" onMouseDown={() => closeKitsSheet()} />
      <div className="kits-sheet" data-kits-sheet="" role="dialog" aria-label="Kits" tabIndex={-1} ref={ref}
        onMouseDown={(e) => e.stopPropagation()}>
        <header className="kits-sheet__top">
          <h3 className="kits-sheet__title">Kits</h3>
          <p className="kits-sheet__sub">A kit draws one panel in a sandbox. Each starts off; turning one on is yours.</p>
          <button type="button" className="pf__verb pf__verb--word kits-sheet__close" onClick={() => closeKitsSheet()}>Close</button>
        </header>
        {!kits.loaded ? <p className="kits-sheet__lead">Reading kits…</p> : kits.rows.length === 0 ? (
          <p className="kits-sheet__lead" data-kits-none="">No kits found. Built kits come from npm run build:studio; your own go in the kits folder of the app's settings folder.</p>
        ) : (
          <div className="kits-sheet__body">
            <ul className="kits-sheet__rows" role="listbox" aria-label="Kits">
              {kits.rows.map((r) => (
                <li key={r.name}>
                  <button type="button" role="option" aria-selected={r.name === focus} className="kits-sheet__row" data-kits-row={r.name}
                    data-kits-state={r.on ? 'on' : r.errors.length > 0 ? 'failing' : 'off'} onClick={() => pick(r.name)}>
                    <span className="kits-sheet__row-name">{r.kit?.title ?? r.name}</span>
                    <span className="kits-sheet__row-state">{r.on ? 'on' : r.errors.length > 0 ? "can't turn on" : 'off'}</span>
                  </button>
                </li>
              ))}
            </ul>
            {(() => { const row = kits.rows.find((r) => r.name === focus); return row === undefined ? null : <KitDetail key={row.name} row={row} onSaid={setSaid} /> })()}
          </div>
        )}
        {said === null ? null : <p className="kits-sheet__said" role="status" data-kits-said="">{said}</p>}
      </div>
    </>
  )
}
