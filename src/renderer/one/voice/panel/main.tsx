import { createRoot } from 'react-dom/client'
import type { QuickBridge } from '@shared/voice'
import { QuickPanel } from './QuickPanel'

declare global {
  interface Window {
    /** Only in the menu bar panel's own page (`src/quick/preload.ts`). */
    quick: QuickBridge
  }
}

createRoot(document.getElementById('root') as HTMLElement).render(<QuickPanel bridge={window.quick} />)
