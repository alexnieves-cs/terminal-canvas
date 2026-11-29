/**
 * Stage 1 prototype (M702). The Kits sheet (what is installed, on or off)
 * and the review sheet a kit must pass through before it runs. Turning a kit
 * on happens only here, on the person's press.
 */
import { useEffect, useState, type JSX } from 'react'
import { isOn, runWords, turnOff, turnOn } from '@shared/studio/kit-supervisor'
import { reachOf, ASK_WORDS } from '@shared/studio/kit-manifest'
import { studio, toast, type Panel } from './model'
import { useStore } from './store'
import { KIND_ICON, Check, Cross } from './icons'
import { verifyKit, type Check as KitCheck } from './verify-kit'

const close = (): void => studio.set((s) => ({ ...s, sheet: null }))

export function Sheet(): JSX.Element | null {
  const sheet = useStore(studio, (s) => s.sheet)
  useEffect(() => {
    const k = (e: KeyboardEvent): void => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  if (!sheet) return null
  return sheet.kind === 'kits' ? <KitsSheet /> : <ReviewSheet name={sheet.kit} />
}

export function addKitPanel(name: string, at?: [number, number]): Panel | null {
  const s = studio.get()
  const kit = s.kits[name]
  if (!kit) return null
  const n = s.panels.filter((p) => p.kit === name).length + 1
  const id = n === 1 && !s.panels.some((p) => p.id === name) ? name : `${name}-${n}`
  const r = document.querySelector('.canvas')?.getBoundingClientRect()
  const c = s.cam
  const x = at?.[0] ?? Math.round(((r?.width ?? 1200) / 2 - c.x) / c.z - kit.panel.size[0] / 2)
  const y = at?.[1] ?? Math.round(((r?.height ?? 800) / 2 - c.y) / c.z - kit.panel.size[1] / 2)
  const p: Panel = { id, kind: 'kit', kit: name, title: kit.title, x, y, w: kit.panel.size[0], h: kit.panel.size[1] }
  studio.set((st) => ({ ...st, panels: [...st.panels, p], selPanel: id }))
  return p
}

function KitsSheet(): JSX.Element {
  const kits = useStore(studio, (s) => s.kits)
  const sw = useStore(studio, (s) => s.switches)
  const runs = useStore(studio, (s) => s.runs)
  const panels = useStore(studio, (s) => s.panels)
  const list = Object.values(kits).sort((a, b) => a.title.localeCompare(b.title))
  const now = Date.now()
  return (
    <div className="side" role="dialog" aria-label="Kits">
      <div className="sh">
        <h2>Kits <small>{list.length} installed, {list.filter((k) => isOn(sw, k.name)).length} on</small><button className="x" onClick={close} aria-label="Close">×</button></h2>
        <p className="lede">A kit is a folder with kit.json and a page. Each runs in its own sandbox with no network, and stays off until you turn it on here.</p>
      </div>
      <div className="sb">
        <div className="rows">
          {list.map((k) => {
            const on = isOn(sw, k.name)
            const mine = panels.filter((p) => p.kit === k.name)
            const bad = mine.map((p) => runs[p.id]).find((r) => r && (r.state === 'backoff' || r.state === 'stopped'))
            const Icon = KIND_ICON[k.name]
            return (
              <div key={k.name} className="row">
                {Icon ? <Icon /> : <span className="kg" />}
                <span>{k.title} <small>{k.version}</small></span>
                <span className={`r${bad ? ' bad' : ''}`}>
                  {bad ? runWords(bad, now) : on ? `${mine.length} ${mine.length === 1 ? 'panel' : 'panels'}` : k.asks.length ? `asks for ${k.asks.length}` : 'off'}
                  {on && <button className="btn s sm" onClick={() => { addKitPanel(k.name); close() }}>Add panel</button>}
                  <button className="sw" role="switch" aria-checked={on} aria-label={`${k.title} ${on ? 'on' : 'off'}`} onClick={() => {
                    if (on) { studio.set((s) => ({ ...s, switches: turnOff(s.switches, k.name) })); toast(`Turned ${k.title} off. Its panels stay, blank, until you turn it on`) }
                    else studio.set((s) => ({ ...s, sheet: { kind: 'review', kit: k.name } }))
                  }} />
                </span>
              </div>
            )
          })}
        </div>
        <h3>Write your own</h3>
        <p className="lede" style={{ marginTop: 0 }}><code>tc kit new my-kit</code> makes the folder; <code>tc kit verify my-kit</code> runs these checks. docs/kits.md has the whole API.</p>
      </div>
    </div>
  )
}

function ReviewSheet({ name }: { name: string }): JSX.Element | null {
  const kit = useStore(studio, (s) => s.kits[name])
  const [checks, setChecks] = useState<KitCheck[] | null>(null)
  useEffect(() => { let live = true; void verifyKit(name).then((c) => { if (live) setChecks(c) }); return () => { live = false } }, [name])
  if (!kit) return null
  const reach = reachOf(kit)
  const passed = checks?.every((c) => c.ok) ?? false
  const on = (): void => {
    studio.set((s) => ({ ...s, switches: turnOn(s.switches, kit.name, kit.asks), sheet: null }))
    if (!studio.get().panels.some((p) => p.kit === kit.name)) addKitPanel(kit.name)
    toast(`Turned ${kit.title} on`)
  }
  return (
    <div className="side" role="dialog" aria-label={`Review ${kit.title}`}>
      <div className="sh">
        <h2>Turn on {kit.title}? <small>{kit.version}, kits/{kit.name}</small><button className="x" onClick={close} aria-label="Close">×</button></h2>
        {kit.description && <p className="lede">{kit.description}</p>}
      </div>
      <div className="sb">
        <h3>It can</h3>
        <ul>{reach.can.map((t) => <li key={t} className="can"><Check />{t}</li>)}</ul>
        {kit.asks.length > 0 && (<>
          <h3 className="need">It asks for</h3>
          <div className="askbox">{kit.asks.map((a) => <div key={a}>{ASK_WORDS[a]}</div>)}</div>
        </>)}
        <h3>It can't</h3>
        <ul>{reach.cant.map((t) => <li key={t} className="cant"><Cross />{t}</li>)}</ul>
        <h3>Checks</h3>
        <div className="checks">
          {checks ? checks.map((c) => [<span key={`${c.label}a`}>{c.label}</span>, <span key={`${c.label}b`} style={{ color: c.ok ? undefined : 'var(--state-failed-text)' }}>{c.detail}</span>]) : <span>Checking</span>}
        </div>
      </div>
      <div className="sa">
        <span className="note">{checks && !passed ? 'A check failed, so it can\'t be turned on.' : 'You can turn it off any time in Kits.'}</span>
        <button className="btn s" onClick={close}>Keep off</button>
        <button className="btn p" disabled={!passed} onClick={on}>Turn on</button>
      </div>
    </div>
  )
}
