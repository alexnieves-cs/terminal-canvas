/* esbuild entry for verify:agents-acp (M847, AG4). The ACP codec, the
   manager that rides it, the backend rows and adapters, and the renderer's
   availability and picker reads that decide whether an opt-in row is offered.
   `reasons.ts` reaches React through useLabs (a hook it does not call here);
   esbuild bundles it, and no check renders anything. */
module.exports = {
  acp: require('../src/shared/acp-transcript'),
  session: require('../src/main/agent-session'),
  backends: require('../src/shared/agent-backends'),
  adapters: require('../src/main/backend-adapters'),
  support: require('../src/shared/agent-support'),
  labs: require('../src/shared/labs'),
  settings: require('../src/shared/settings-schema'),
  reasons: require('../src/renderer/palette/commands/reasons'),
  sheet: require('../src/renderer/palette/spawn-sheet')
}
