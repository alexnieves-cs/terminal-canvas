# M960: rules a person writes for accepting work

Lane RU of the [finish run](../finish/RUN.md). A person can write "Documentation changes may merge into
main when npm test passes", and the app then accepts such a change the way their own press would.

## What changed

- **`src/shared/accept-rules.ts`**: the judge. A pure function over a receipt, the changed paths and what
  main read for itself. Also the path patterns, the sentence each rule reads as, and the file's parser.
- **`src/main/accept-rules-store.ts`**: the rules, the switch and every use, in one file in the app's own
  folder (`accept-rules.json`).
- **`src/main/accept-rules.ts`**: reads the facts and accepts through Decisions' own doors:
  `review:identity` again, `review:commit` with `expect`, `lane:merge` with `expectHead`.
- **`src/main/lane-company.ts`**: which panels were ever opened in a folder, kept after they close.
- **`src/renderer/rules/`**: the editor (Settings, Rules), the runner, and the line on Decisions.
- **Accept itself is stricter.** A merge now names the branch and commit it lands on (`expectInto`,
  `expectIntoHead`), and answers `moved` when the main tree switched branch or gained a commit after the
  plan. `git merge` gets `--commit`, because `mergeoptions=--no-commit` left a half merge that exited 0.
- **A bug in Run checks.** `reconcileWatchers` could sweep the watcher being created, so a check that ended
  quickly lost its result. It read as "result unknown". Fixed in `watch-handlers.ts`.

## Decisions

- **No rule exists until a person writes one.** The editor opens blank, and nothing suggests or widens one.
- **A rule cannot arrive from outside.** It is not a setting, a layout key or a repository file, because
  each of those can be somebody else's. An unreadable file is no rule in force, and says so.
- **Unknown stops it.** Unread, stale or shared evidence, a working agent, an open comment or an unmet
  criterion each stop a rule, with the reason shown on Decisions.
- **Only a check the app ran counts.** An agent typing the command in its own terminal proves nothing here.
  Any file touched after the run began makes that run unusable, including one changed and put back.
- **A rename counts on both sides, and every commit counts.** A file added in one commit and removed in the
  next still lands in the history, so its path is judged too.
- **A wildcard never reaches a dot file, an agent's instruction file or a build script.** Those are named
  in full or left to the person.
- **It never pushes and never opens a pull request.**
- **The use is written before the merge**, so nothing lands by a rule without a record. One cut short by a
  quit finds its merge again by the merge commit's parents.

## What it guards against, and what it does not

It guards against work that is unfinished, unproven or bigger than the rule agreed to. It is not a
boundary against a hostile program: anything running as the person can already run `git merge`.

## Limits

- Run history starts when the app does. After a restart the check has to run again.
- Any other panel ever opened in the lane leaves the task to the person, even one opened to look around,
  and so does replacing the task's own chat.
- Once a rule lands one task, other lanes are behind and wait until they are brought up to date.
- A check that creates a file at the top of the folder cannot prove a change that deletes a page there.
- The list keeps 200 uses. An older one stops saying "by your rule" on Decisions; its merge commit says it.
- The older Accept in the review panel does not pass the two new fields yet (request Q-016).

## Checks

`verify:accept-rules` (plain node, the real merger, committer and watcher over real repositories):
`accept-rules.*` and `lane-merge.into.*`. Also run by hand in the real app on Linux: a rule written in
Settings, Run checks, the merge, the line on Decisions, and Pause.
