/**
 * Stage 1 prototype (M702, M703). The top bar's console: the same `tc`
 * lines an agent sends over the control socket, parsed by
 * src/shared/studio/tc-studio.ts. What the socket refuses (turning a kit on,
 * approving a wire) it refuses here too; those stay presses.
 */
import { useEffect, useRef, useState, type JSX } from 'react'
import { parseStudioLine, type StudioRequest } from '@shared/studio/tc-studio'
import { isOn, runWords, turnOff } from '@shared/studio/kit-supervisor'
import { studio, connect, disconnect } from './model'
import { useStore } from './store'
import { hosts } from './kit-host'
import { signal } from './agents'
import { verifyKit } from './verify-kit'
import { addKitPanel } from './Sheets'
import { Search } from './icons'

type Line = { cls: 'me' | 'ok' | 'no' | ''; text: string }
const say = (lines: Line[]): void => studio.set((s) => ({ ...s, consoleOut: [...s.consoleOut, ...lines].slice(-60) }))

function spaces(): string[] {
  return [...new Set(Object.values(studio.get().kits).flatMap((k) => k.verbs.map((v) => v.split('.')[0])))]
}

/** Run one line. Exported so the live verify drives exactly what a person types. */
export async function runLine(line: string): Promise<Line[]> {
  const t = line.trim()
  if (!t) return []
  const p = parseStudioLine(t.startsWith('tc ') ? t : `tc ${t}`, spaces())
  if (!p.ok) return [{ cls: 'no', text: p.reason }]
  return exec(p.req)
}

async function exec(r: StudioRequest): Promise<Line[]> {
  const s = studio.get()
  switch (r.verb) {
    case 'kit.list':
      return Object.values(s.kits).map((k) => {
        const runs = s.panels.filter((p) => p.kit === k.name).map((p) => runWords(s.runs[p.id] ?? { state: 'off', crashes: [], refused: 0 }, Date.now()))
        return { cls: '', text: `${k.name.padEnd(11)} ${k.version}  ${isOn(s.switches, k.name) ? 'on ' : 'off'}  ${runs.length ? runs.join(', ') : 'no panels'}` }
      })
    case 'kit.verify': {
      const c = await verifyKit(r.folder)
      return [...c.map((x) => ({ cls: (x.ok ? 'ok' : 'no') as Line['cls'], text: `${x.ok ? 'pass' : 'FAIL'}  ${x.label}: ${x.detail}` })), { cls: c.every((x) => x.ok) ? 'ok' : 'no', text: c.every((x) => x.ok) ? `${r.folder} is ready to turn on` : `${r.folder} can't be turned on yet` }]
    }
    case 'kit.new':
      return [{ cls: '', text: `In the app this writes kits/${r.name}/ from the template. The web demo has no disk: copy docs/kits/template to src/web/studio/kits/${r.name}, as docs/kits.md says.` }]
    case 'kit.on':
      if (!s.kits[r.name]) return [{ cls: 'no', text: `No kit called ${r.name}` }]
      studio.set((st) => ({ ...st, sheet: { kind: 'review', kit: r.name } }))
      return [{ cls: '', text: `Opened the review for ${r.name}. Turning it on is yours to press.` }]
    case 'kit.off':
      if (!isOn(s.switches, r.name)) return [{ cls: '', text: `${r.name} is already off` }]
      studio.set((st) => ({ ...st, switches: turnOff(st.switches, r.name) }))
      return [{ cls: 'ok', text: `Turned ${r.name} off` }]
    case 'panel.new': {
      if (!s.kits[r.kind]) return [{ cls: 'no', text: `No kit called ${r.kind}. tc kit list shows them.` }]
      const p = addKitPanel(r.kind, r.at)
      return p ? [{ cls: 'ok', text: `Added ${p.id}${isOn(s.switches, r.kind) ? '' : `; ${r.kind} is off until you turn it on`}` }] : [{ cls: 'no', text: 'Could not add it' }]
    }
    case 'wire.add': {
      const res = connect(r.from, r.to, { by: 'tc', replace: r.replace })
      if (!res.ok) return [{ cls: 'no', text: res.reason }]
      return [{ cls: 'ok', text: res.wire.pending ? `${res.wire.id} waits for your OK: it writes outside the canvas` : `${res.wire.id} ${r.from.panel}.${r.from.port} to ${r.to.panel}.${r.to.port}` }]
    }
    case 'wire.rm':
      return disconnect(r.id) ? [{ cls: 'ok', text: `Removed ${r.id}; ⌘Z puts it back` }] : [{ cls: 'no', text: `No wire ${r.id}` }]
    case 'wire.list':
      return s.wires.filter((w) => !r.panel || w.from.panel === r.panel || w.to.panel === r.panel)
        .map((w) => ({ cls: '' as const, text: `${w.id.padEnd(5)} ${w.from.panel}.${w.from.port} to ${w.to.panel}.${w.to.port}${w.pending ? '  (waits for your OK)' : ''}${w.by ? `  by ${w.by}` : ''}` }))
    case 'agent.signal':
      return [{ cls: '', text: signal(r.panel, r.event, r.message) }]
    case 'kit.verb': {
      const verb = `${r.space}.${r.name}`
      const targets = s.panels.filter((p) => p.kit && s.kits[p.kit]?.verbs.includes(verb) && (!r.panel || p.id === r.panel))
      if (!targets.length) return [{ cls: 'no', text: r.panel ? `${r.panel} has no command ${verb}` : `No open panel takes ${verb}` }]
      const h = hosts.get(targets[0].id)
      if (!h) return [{ cls: 'no', text: `${targets[0].id} is not running` }]
      return [{ cls: '', text: await h.verb(r.name, r.args) }]
    }
  }
}

export function Console(): JSX.Element {
  const out = useStore(studio, (s) => s.consoleOut)
  const [v, setV] = useState('')
  const [open, setOpen] = useState(false)
  const hist = useRef<string[]>([])
  const log = useRef<HTMLDivElement>(null)
  const at = useRef(-1)
  // The newest answer stays in view.
  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight }, [out, open])
  const run = async (): Promise<void> => {
    const line = v
    setV('')
    if (!line.trim()) return
    hist.current.push(line)
    at.current = -1
    say([{ cls: 'me', text: `tc ${line.replace(/^tc\s+/, '')}` }])
    say(await runLine(line))
  }
  return (
    <div className="find">
      <Search />
      <input
        id="console" value={v} placeholder="Run a tc command: wire list, kit verify scene, scene view top"
        aria-label="tc console" autoComplete="off" spellCheck={false}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void run()
          else if (e.key === 'Escape') (e.target as HTMLInputElement).blur()
          else if (e.key === 'ArrowUp' && hist.current.length) { at.current = at.current < 0 ? hist.current.length - 1 : Math.max(0, at.current - 1); setV(hist.current[at.current]) }
        }}
      />
      <kbd>⌘K</kbd>
      {open && out.length > 0 && <div className="out" role="log" ref={log}>{out.map((l, i) => <div key={i} className={l.cls}>{l.text}</div>)}</div>}
    </div>
  )
}
