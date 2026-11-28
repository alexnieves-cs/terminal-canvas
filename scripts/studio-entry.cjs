/* Bundle entry for the Stage 1 studio checks (verify:kits, verify:wires,
   verify:command). Every module here is pure TypeScript under
   src/shared/studio: no DOM, no electron. Plain-node tier. */
module.exports = {
  ...require('../src/shared/studio/port-types'),
  ...require('../src/shared/studio/kit-manifest'),
  ...require('../src/shared/studio/kit-sandbox'),
  ...require('../src/shared/studio/kit-supervisor'),
  ...require('../src/shared/studio/kit-gpu'),
  ...require('../src/shared/studio/wires'),
  ...require('../src/shared/studio/agent-signal'),
  ...require('../src/shared/studio/command-lanes'),
  ...require('../src/shared/studio/tc-studio')
}
