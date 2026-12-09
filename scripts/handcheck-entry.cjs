/**
 * esbuild entry for `npm run handcheck` (M136): the four automated arms reach
 * the same production functions the app calls — `listPlugins` over the real
 * CLI, `createSkill` under a fenced home, `renameInShelf` over a shelf whose
 * destination is occupied — so a green arm is evidence about shipped code,
 * not about a copy of it.
 */
module.exports = {
  ...require('../src/main/plugin-list.ts'),
  ...require('../src/main/skill-write.ts'),
  ...require('../src/shared/skills.ts'),
  /* M723. The argv the app really builds, for the flag arms (13, 14). */
  ...require('../src/main/agent-session-args.ts'),
  codexArgs: require('../src/shared/codex-transcript.ts').codexArgs,
  /* M723. The fork's own cut and folder rule, for arms 15 and 16. */
  ...require('../src/shared/turn-fork.ts'),
  /* M723. The app-server codec, for the recorded real turn (17). */
  codexApp: require('../src/shared/codex-app-transcript.ts')
}
