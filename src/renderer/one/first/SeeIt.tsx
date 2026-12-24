import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { Button, Sheet } from '@renderer/eight'
import { SKYLINE_NAME_MAX } from '@shared/practice'

/** The name on the first card's picture, so that the only thing that is different is the change. */
const SAME = 'Ada Byron'

/** M1293. Closed before anything was drawn, it has not been seen, and is offered again. What you accepted, working: the same picture the first card showed, drawn by the project as it is now, and then yours. */
export function SeeIt({ dir, onClose, onOwn }: { dir: string; onClose: (seen: boolean) => void; onOwn: () => void }): JSX.Element {
  const [drawn, setDrawn] = useState<{ name: string; svg: string }>()
  const [trouble, setTrouble] = useState<string>()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(true)
  const here = useRef(true), drawing = useRef(false)
  const draw = useCallback(async (who: string): Promise<void> => {
    if (drawing.current) return
    drawing.current = true
    setBusy(true)
    const r = await window.canvas.practice.picture(dir, who).catch((e: unknown) => ({ kind: 'refused' as const, reason: e instanceof Error ? e.message : String(e) }))
    drawing.current = false
    if (!here.current) return
    setBusy(false)
    if (r.kind === 'picture') { setDrawn({ name: who, svg: r.svg }); setTrouble(undefined) } else setTrouble(`It could not be drawn: ${r.reason}.`)
  }, [dir])
  useEffect(() => { here.current = true; void draw(SAME); return () => { here.current = false } }, [draw])
  return (
    <Sheet title="Your change, working" onClose={() => onClose(drawn !== undefined)} modal wide className="one-first-see" actions={<><Button big onClick={() => onClose(drawn !== undefined)}>Done</Button><Button big look="main" onClick={onOwn}>Start on my own project</Button></>}>
      {(busy || drawn !== undefined) && <div className="one-first-see__picture" aria-busy={busy}>{drawn !== undefined && <img src={`data:image/svg+xml,${encodeURIComponent(drawn.svg)}`} alt={`What the project draws now for the name ${drawn.name}.`} />}</div>}
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim() !== '') void draw(name.trim()) }}>
        <label>Draw your own name<input value={name} maxLength={SKYLINE_NAME_MAX} autoComplete="off" spellCheck={false} onChange={(e) => setName(e.target.value)} /></label>
        <Button type="submit" aria-disabled={busy || name.trim() === '' || undefined}>{busy ? 'Drawing' : 'Draw it'}</Button>
      </form>
      <p className="one-first__trouble" role="alert">{trouble}</p>
    </Sheet>
  )
}
