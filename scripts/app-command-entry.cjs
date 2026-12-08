/* Bundle entry for verify:app-command (M704, the app). The scanner and the
   state machine, the PTY manager (driven through a fake backend: no PTY, no
   Electron), the event log's writer, and the Command page's pure model and
   lanes. Plain-node tier. */
module.exports = {
  ...require('../src/main/agent-state'),
  PtyManager: require('../src/main/pty-manager').PtyManager,
  createEventLog: require('../src/main/event-log').createEventLog,
  parseEventLog: require('../src/shared/event-log').parseEventLog,
  lanes: require('../src/shared/studio/command-lanes'),
  model: require('../src/renderer/command/command-model'),
  shortcuts: require('../src/shared/shortcuts')
}
