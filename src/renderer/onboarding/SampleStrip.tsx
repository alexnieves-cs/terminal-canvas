import type { JSX } from 'react'
import { SAMPLE_STRIP } from '@shared/sample-canvas'

/**
 * M833 (FR3). The label a sample canvas wears while any of its panels is
 * open: one line saying what is scripted and what is real, and Clear sample,
 * which closes every sample panel in one click. The caller decides when it
 * shows (a panel titled as a sample exists) and what Clear closes.
 */
export function SampleStrip({ onClear }: { onClear: () => void }): JSX.Element {
  return (
    <div className="sample-strip" data-sample-strip="" role="region" aria-label="Sample canvas">
      <p>{SAMPLE_STRIP.sentence}</p>
      <button type="button" className="rd-onboard__custom" data-sample-clear="" title="Close every sample panel" onClick={onClear}>{SAMPLE_STRIP.clear}</button>
    </div>
  )
}
