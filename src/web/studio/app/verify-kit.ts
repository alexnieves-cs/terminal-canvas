/**
 * Stage 1 prototype (M702). What `tc kit verify` and the review sheet check
 * about a kit before anyone turns it on: its manifest, the page's CSP, the
 * frame's sandbox, where its scripts come from, and that it gets an origin
 * of its own.
 */
import { parseKitManifest } from '@shared/studio/kit-manifest'
import { KIT_SANDBOX, kitCsp, sandboxIsTight } from '@shared/studio/kit-sandbox'
import { KIT_ORIGINS } from './kit-host'

export interface Check { label: string; ok: boolean; detail: string }

export async function verifyKit(folder: string): Promise<Check[]> {
  const out: Check[] = []
  const base = `kits/${encodeURIComponent(folder)}/`
  let entry = 'panel.html'
  try {
    const r = await fetch(`${base}kit.json`, { cache: 'no-store' })
    if (!r.ok) return [{ label: 'kit.json', ok: false, detail: `not found in kits/${folder}` }]
    const p = parseKitManifest(await r.json())
    if (!p.ok) out.push({ label: 'kit.json', ok: false, detail: p.errors.join('; ') })
    else {
      entry = p.kit.panel.entry
      out.push({ label: 'kit.json', ok: p.kit.name === folder, detail: p.kit.name === folder ? `valid, ${Object.keys(p.kit.inputs).length} inputs, ${Object.keys(p.kit.outputs).length} outputs, ${p.kit.verbs.length} commands` : `name ${p.kit.name} does not match the folder` })
    }
  } catch (e) { return [{ label: 'kit.json', ok: false, detail: `not JSON: ${String(e).slice(0, 80)}` }] }
  try {
    const html = await (await fetch(base + entry, { cache: 'no-store' })).text()
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const csp = doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? ''
    out.push({ label: 'Network', ok: csp === kitCsp(), detail: csp === kitCsp() ? "none: connect-src 'none'" : 'the page does not carry the kit CSP' })
    const srcs = [...doc.querySelectorAll('script')].map((s) => s.getAttribute('src') ?? '(inline)')
    const own = srcs.every((s) => s !== '(inline)' && !/^[a-z]+:|^\/\//i.test(s) && !s.includes('..'))
    out.push({ label: 'Scripts', ok: own && srcs.length > 0, detail: own ? `${srcs.length} from its own folder` : `not all from its folder: ${srcs.join(', ')}` })
  } catch { out.push({ label: 'Page', ok: false, detail: `${entry} did not load` }) }
  out.push({ label: 'Sandbox', ok: sandboxIsTight(KIT_SANDBOX), detail: `${KIT_SANDBOX} only` })
  const origin = KIT_ORIGINS[folder]
  out.push({ label: 'Origin', ok: !!origin && origin !== location.origin, detail: origin ? `its own, ${new URL(origin).host}` : 'shares the page origin (start with serve:studio)' })
  return out
}
