# M746: The Command page's ⌘↵ hint sits on one card

Every needs-you card on the Command page drew `⌘↵` on its primary button, so three cards each
promised to be what one key press answers. ⌘↵ answers one card: the ask in focus, else the oldest
(`answerTarget`). The hint is now drawn only on that card, and moves with the focus.

Also seen on this page and fixed by M745: a needs-you card's task line read the panel's name
("Codex — recipe-export") for every agent the work item did not name, because the page reads its
task titles from the same session board. It now reads the task ("Recipe CSV export").
`appcmd.keys.3`.
