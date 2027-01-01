import { randomBytes } from 'node:crypto'
import { app } from 'electron'
import type { DecideAsk, DecideReply } from '../../shared/decide'
import { IPC_EVENTS } from '../../shared/ipc-contract'
import { createDecide, decideRow, type Decide } from '../decide'
import { recordDecision } from '../decision-audit'
import { requestFromRendererWith } from '../ipc'
import { liveContents, readyContents, type MainState } from './context'
import { oneZoomOpen } from './one-window'
import type { Stores } from './stores'

/**
 * M1210. The one door for deciding from outside the window, over the real one.
 * The menu bar and the phone each take `decide.for(...)`; both read `state` at
 * use, so a window opened later is the window that is asked.
 */
export function createDecideWiring(state: MainState, stores: Pick<Stores, 'layoutStore' | 'runLedger' | 'decisionAudit'>): Decide {
  const decide = createDecide({
    closed: () => (!oneZoomOpen(stores.layoutStore) ? 'The app is showing the canvas, so nothing can be answered from here. Choose View, then Your Rooms.'
      : liveContents(state) === null ? 'The window is closed, so nothing can be answered from here. Open Terminal Canvas first.'
        : readyContents(state) === null ? 'The window is still opening. Try again in a moment.' : null),
    ask: async (req, ms) => {
      const wc = readyContents(state)
      return wc === null ? null : requestFromRendererWith<DecideReply | null, DecideAsk>(wc, IPC_EVENTS.DECIDE_ASK, req, null, ms)
    },
    key: () => randomBytes(18).toString('base64url'),
    record: (row) => { void recordDecision(stores.runLedger, stores.decisionAudit, decideRow(row, Date.now())) }
  })
  // A page that is gone tells nobody. One that opens says so itself.
  app.on('browser-window-created', (_event, win) => { win.on('closed', () => decide.changed()) })
  return decide
}
