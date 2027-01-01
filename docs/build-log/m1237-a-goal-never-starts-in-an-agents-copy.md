# M1237: a goal never starts in an agent's own copy of the repository

The prompt bar guesses the repository from where most of the canvas is. Once agents are at work, that is their own copies
(worktrees), and git calls each of those a repository. The next goal would have been built on another agent's branch that
nobody had accepted. The menu bar's lane found it in the real app.

- A copy now counts for the repository it was made from (`one/lead/folder.ts`). When the list of copies cannot be read there is
  no guess, and the bar asks.
- The repository you last gave a goal to comes before any guess, as the desk always said it did.
- The desk looks once more when a new room is asked for, whoever asks: the bar, your voice or the menu bar. So a copy that was
  kept as the last folder, or chosen by hand, is its repository too.

Checks: `desk.folder.1`, `desk.folder.2`.
Left: a room that was already opened in a copy goes on there, because its agents are there. A copy that an agent made by itself
with git is not in the app's list, and still counts as a repository.
