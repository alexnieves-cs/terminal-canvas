/* M702. TEST ONLY: a stand-in for node-pty when its native module does not
   load (this repo ships prebuilds for darwin and win32 only, so a Linux CI
   box can't load pty.node). Loaded with NODE_OPTIONS=--require by
   verify-app-kits-electron.cjs and nothing else, and only takes over when
   the real require throws: where node-pty loads, the real one is used.

   It is a fourth distortion beside real-app.cjs's three, and it is stated in
   that suite's header: a terminal panel in the launched app has no shell
   behind it. The kit checks never open a terminal. */
'use strict'
const Module = require('node:module')
const realLoad = Module._load
Module._load = function load(request) {
  if (request !== 'node-pty') return realLoad.apply(this, arguments)
  try {
    return realLoad.apply(this, arguments)
  } catch {
    console.log('[pty-stub] node-pty did not load here; terminals have no shell in this run')
    const { EventEmitter } = require('node:events')
    return {
      spawn: () => {
        const e = new EventEmitter()
        return {
          pid: 0, cols: 80, rows: 24, process: 'stub', handleFlowControl: false,
          onData: (f) => { e.on('d', f); return { dispose() {} } },
          onExit: (f) => { e.on('x', f); return { dispose() {} } },
          write() {}, resize() {}, clear() {}, pause() {}, resume() {},
          kill() { e.emit('x', { exitCode: 0 }) }
        }
      }
    }
  }
}
