/* esbuild entry for verify:app-wires (M703, the app). The wire model on
   panels (parse, adapt, history, prune), the wire layer's pure judging and
   bus, the built-in sources, the kit side a value goes into (kit-bus and
   kit-host, with a fake frame port), and the `tc wire` doors (CLI, socket
   protocol, handler, the canvas's answer). Plain-node tier: electron is
   external and never reached. */
module.exports = {
  wires: require('../src/shared/studio/wires'),
  portTypes: require('../src/shared/studio/port-types'),
  panelWires: require('../src/shared/studio/panel-wires'),
  parsePanel: require('../src/shared/layout-schema/panels').parsePanel,
  parseLayout: require('../src/shared/layout-schema/workspaces').parseLayout,
  adapt: require('../src/renderer/panels/layout-adapt'),
  panels: require('../src/renderer/panels/panels'),
  history: require('../src/renderer/panels/history'),
  ports: require('../src/renderer/wires/wire-ports'),
  judge: require('../src/renderer/wires/wire-judge'),
  bus: require('../src/renderer/wires/wire-bus'),
  sources: require('../src/renderer/wires/wire-sources'),
  agentsSource: require('../src/renderer/wires/agents-source'),
  answer: require('../src/renderer/wires/wire-answer'),
  wireKits: require('../src/renderer/wires/wire-kits'),
  kitBus: require('../src/renderer/kits/kit-bus'),
  kitHost: require('../src/renderer/kits/kit-host'),
  kitStore: require('../src/renderer/kits/kit-store'),
  wireAsk: require('../src/shared/wire-ask'),
  protocol: require('../src/main/control-protocol'),
  handler: require('../src/main/control-handler'),
  cli: require('../src/cli/tc')
}
