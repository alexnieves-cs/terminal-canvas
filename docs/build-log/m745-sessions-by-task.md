# M745: The Sessions page files every agent under its task

Grouped by task, the Sessions page put only the ONE panel each work item names (`panelId`) under
the task, and every other agent and shell of the task under "No task". On the sample canvas the
Recipe CSV export task drew four panels inside its region, and the page listed one of them under
the task and three under "No task".

The page now reads a task's sessions as its members, the same set the canvas frames as the task's
region (`canvas/task-members.ts`: the named panel, a work card, one-hop links, reviews). The
worktree lane and recorded runs are left out because the page reads the saved layout, which holds
neither, and a guessed lane is worse than none. The task that names a panel still wins; a panel
held by two tasks stays under neither, as before. `rd-sessions.members.1`.
