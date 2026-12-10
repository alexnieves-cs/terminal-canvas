import type { PersistedTemplate } from '../templates'
import starters from './starters.json'

/**
 * M855 (WF5). SIX STARTER WORKFLOWS, shipped as DATA in `starters.json`:
 * fix a bug test first, a second agent reviews, work through a list
 * overnight, update a dependency, sweep the docs, review a pull request.
 *
 * Data rather than code so a new starter is a JSON entry a person can read in
 * a diff, in exactly the shape a saved template has in the layout file. They
 * join `BUILT_IN_TEMPLATES` (so they cannot be deleted, and every template
 * door lists them: New from… and Open … as a workflow in the palette).
 *
 * Not run through `parseTemplates` here: the layout reader imports
 * templates.ts, and a reader called while its own importer is still loading
 * is a cycle that reads `undefined` at boot. `verify:workflow-fit
 * wf5.data.1` runs every entry through that reader instead and is red when
 * it would drop or change anything, so the cast below is checked, not hoped.
 *
 * Each one asks only for its blanks (`{{repository}}` and one more), starts
 * its chats with the first message in the composer (never sent: the person
 * presses Send), and its terminals only READ the repository's state.
 */
export const STARTER_WORKFLOWS: readonly PersistedTemplate[] = starters as unknown as PersistedTemplate[]
