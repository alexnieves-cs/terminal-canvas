import { useMemo, type JSX } from 'react'
import { qrOf } from '@shared/phone-qr'

/** Always dark on light, in either theme: some cameras do not read the other way round. The four squares of border are part of it. */
export function QrCode({ text, label }: { text: string; label: string }): JSX.Element | null {
  const drawn = useMemo(() => {
    const rows = qrOf(text)
    return rows === null ? null : { size: rows.length + 8, path: rows.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join('') }
  }, [text])
  if (drawn === null) return null
  return (
    <div className="phone-qr" data-eight="light">
      <svg viewBox={`0 0 ${drawn.size} ${drawn.size}`} role="img" aria-label={label} shapeRendering="crispEdges"><path d={drawn.path} fill="currentColor" /></svg>
    </div>
  )
}
