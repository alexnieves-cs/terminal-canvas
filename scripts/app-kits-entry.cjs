/* esbuild entry for verify:app-kits (M702). electron is external: the main
   modules here touch it only inside functions (registerKitScheme,
   installKitProtocol, registerPanelKitIpc, guardKitFrames), which the suite
   never calls. Everything it does call is node:fs and pure code. */
module.exports = {
  ...require('../src/shared/studio/kit-supervisor'),
  ...require('../src/shared/panel-kits'),
  ...require('../src/shared/studio/kit-sandbox'),
  ...require('../src/main/panel-kits'),
  ...require('../src/main/kit-protocol'),
  ...require('../src/main/control-protocol'),
  ...require('../src/main/control-handler'),
  ...require('../src/cli/tc'),
  parsePanel: require('../src/shared/layout-schema/panels').parsePanel,
  toPanels: require('../src/renderer/panels/layout-adapt').toPanels,
  fromPanels: require('../src/renderer/panels/layout-adapt').fromPanels,
  isTerminalPanel: require('../src/renderer/panels/panels').isTerminalPanel,
  isKitPanel: require('../src/renderer/panels/panels').isKitPanel,
  makeKitPanel: require('../src/renderer/panels/panels').makeKitPanel,
  air: require('../src/web/studio/kits/airspace/air-model'),
  agentsTable: require('../src/renderer/wires/wire-sources').agentsTable,
  checkValue: require('../src/shared/studio/port-types').checkValue
}
