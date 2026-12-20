/* Bundle entry for the palette's pure modules. No DOM, no React, no native
   dependency, so the suite runs under plain node — the same tier as
   viewport-entry.cjs. Palette.tsx and usePalette.ts are deliberately absent:
   they are the React layer, and pulling them in would drag react into a
   bundle that exists precisely to avoid needing a renderer. */
module.exports = {
  /* M89. The one not-connected sentence, so the check can compare bytes. */
  ...require('../src/shared/credential-schema'),
  ...require('../src/renderer/palette/fuzzy'),
  ...require('../src/renderer/palette/palette-model'),
  /* M509. Command panels: the > query, the row's folder. */
  ...require('../src/renderer/palette/command-panel'),
  ...require('../src/renderer/palette/commands'),
  /* M65. The spawn sheet's model — pure. */
  ...require('../src/renderer/palette/spawn-sheet'),
  /* M197. The start-work model: which of the triple the app cannot derive. */
  ...require('../src/renderer/palette/start-work'),
  /* M323. Project-first start: the preselections, Options at rest, the draft. */
  ...require('../src/renderer/palette/start-work-first'),
  /* M80. The template model: holes, fill, placement, the named refusal. */
  ...require('../src/renderer/palette/template-model'),
  /* M104. The lineups and their preview plan — pure. */
  ...require('../src/shared/lineups'),
  /* M496. The cut list's hidden surfaces: which rows each lab hides. */
  ...require('../src/shared/labs'),
  /* M66. The settings definitions, for the voice check. */
  ...require('../src/shared/settings-schema'),
  /* M901. The settings page's sections: where the extras' switches show. */
  sectionsFor: require('../src/renderer/settings/panes').sectionsFor,
  /* Brief #19. Which advanced features a panel's ⋯ menu offers — pure. */
  ...require('../src/renderer/canvas/advanced-doors')
}
