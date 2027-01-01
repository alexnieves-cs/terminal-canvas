import { useEffect, useState, type JSX } from 'react'
import type { ImageResult } from '@shared/starter'
import { quoted } from './Story'
import { safe, type Step } from './steps'

const TEXT_MAX = 6000

type Browse = Extract<Step, { kind: 'browse' }>

/** The last few pictures, so that dragging back and forth reads none of them twice. */
type Seen = ImageResult | { kind: 'unread' }
const kept = new Map<string, Promise<Seen>>()
function read(path: string): Promise<Seen> {
  const had = kept.get(path)
  const is = had ?? window.canvas.image.read(path).catch((): Seen => { kept.delete(path); return { kind: 'unread' } })
  kept.delete(path)
  kept.set(path, is)
  if (kept.size > 12) kept.delete(kept.keys().next().value as string)
  return is
}

/**
 * M1215. One step in an agent's browser: the page as it looked right after, the
 * address it was at, and what the page said back to it. The picture is the app's
 * own, so it shows whatever the page showed: a scrubber reads text and not pixels.
 */
export function Page({ step, ahead, pause }: { step: Browse; ahead: Step | undefined; /** Somebody is looking: it must not play on. */ pause: () => void }): JSX.Element {
  const { did, said } = step
  const [image, setImage] = useState<Seen | null>(null), [big, setBig] = useState(false)
  const next = ahead?.kind === 'browse' ? ahead.did.picture : undefined
  useEffect(() => {
    let live = true
    if (did.picture !== undefined) void read(did.picture).then((r) => { if (live) setImage(r) })
    if (next !== undefined) void read(next)
    return () => { live = false }
  }, [did.picture, next])
  // A page is read from its top. What a refusal says twice is said once.
  const why = did.refused === undefined ? '' : quoted(did.refused).trim(), whole = said === undefined ? '' : safe(said).trim(), all = why !== '' && whole.startsWith(why) ? whole.slice(why.length).trim() : whole
  const text = all.length > TEXT_MAX ? `${all.slice(0, TEXT_MAX)}\n… and ${(all.length - TEXT_MAX).toLocaleString('en-US')} more letters` : all
  return (
    <div className="proof-walk__event proof-page" tabIndex={0} data-picture={image?.kind === 'data'} data-big={big}>
      {did.url !== undefined && <p className="proof-page__at" title={quoted(did.url)}>{did.refused === undefined ? '' : 'It was on '}{quoted(did.url)}</p>}
      {did.refused !== undefined && <p className="proof-page__no">{quoted(did.refused)}</p>}
      {image?.kind === 'data' && <button type="button" aria-label={big ? 'Show the whole picture' : 'Show the picture larger'} onClick={() => { pause(); setBig(!big) }}><img src={image.dataUrl} alt="The page right after this step" /></button>}
      {did.picture !== undefined && image !== null && image.kind !== 'data' && <p>{image.kind === 'missing' ? 'The picture of this step is no longer there.' : 'The picture of this step could not be read.'}</p>}
      {text !== '' && (image?.kind === 'data' ? <details><summary>What the agent was told</summary><pre>{text}</pre></details> : <pre>{text}</pre>)}
    </div>
  )
}
