# M1237: a goal never starts in an agent's own copy of the repository

The prompt bar guesses the repository from where most of the canvas is. Once agents are at work, that is their own copies
(worktrees), and git calls each of those a repository. The next goal would have been built on another agent's branch that
nobody had accepted. The menu bar's lane found it in the real app.

- A copy now counts for the repository it was made from (`one/lead/folder.ts`). When the list of copies cannot be read there is
  no guess, and the bar asks.
- The repository you last gave a goal to comes before any guess, as the desk always said it did.

Checks: `desk.folder.1`.
Left: a room that was already opened in a copy stays there.
