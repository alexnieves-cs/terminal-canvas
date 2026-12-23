/* verify:meta, part: the invoke channels counted by verify:ipc.
   Loaded by scripts/verify-meta.cjs; run it with npm run verify:meta. */
'use strict'
const { invokeChannels } = require('../ipc-list.cjs')

module.exports = ({ read, ok }) => {
  // ipc-count.1 (M1135). verify:ipc opens Electron, so a pull request does not run it, and two of them added channels
  // and left its count behind before a full run said so. The count is checked against the contract here, where every pull
  // request looks. verify:ipc still does the part that needs Electron: that each channel has a handler.
  const pinned = Number(/^\s*const EXPECTED_CHANNELS = (\d+)\s*$/m.exec(read('scripts/verify-ipc-surface.cjs') ?? '')?.[1])
  const real = invokeChannels().length
  ok('ipc-count.1 verify:ipc expects as many invoke channels as the contract has (a new one is counted in scripts/verify-ipc-surface.cjs, with a line saying what it is)',
    real > 200 && pinned === real, `expected ${pinned}, in the contract ${real}`)
}
