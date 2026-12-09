# M814 — Eight workflow recipes (GD3)

**Lane:** GD (the guide), user-ready plan. **Status:** finished 2026-12-09.

## What landed

`docs/guide/recipes.md`: from a bug to a pull request, two agents on one repository, review then
commit, a list of tasks overnight, a test watcher beside an agent, a handoff, driving the canvas
from Claude Code, and alerts on a phone. Every control a recipe names is checked against the code
by `verify:meta guide.truth.1` (M817): **Open pull request** (`review/TaskReviewPanel.tsx`),
**Watch…** and its "select a panel first" reason, **Run tonight**, `tc plan` and
`tc phone-test` (`src/cli`), `remote.phoneAnswers`.

## Owed

The plan's done-test asks that each recipe be walked in the app with pictures. The cloud has no
Mac to run the app on, so v1 is text only; walking each one and adding a capture per recipe is
owed to a run on the Mac runner (`npm run shot` scenes) once the launch freeze lifts.
