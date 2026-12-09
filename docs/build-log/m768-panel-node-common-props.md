# M768: one set of common props for the sessionless panel arms

Refactor audit finding 8.

`renderPanelNode` (`src/renderer/canvas/PanelNode.tsx`) has one arm per sessionless kind: review,
checklist, file, watcher, browser, note, kit, agents, image, memory, toolbox, chat, github, work,
skill and workflow. Every one of them passed the same eight props by hand: `selected`, `onSelect`,
`onFocus`, `onBeginDrag`, `onClose`, `readOnly`, `onBeginLink` and `linkTarget`. They now spread
one `common` object built once at the top of the function.

- **No value changed.** Each prop has the same value it had in every arm; the file is 65 lines
  shorter.
- **onSelect stays selectAndRaise.** The comment that explains why (onSelectPanel clears the
  dormant id and calls registry.wake, the spawn gesture, which means nothing for a panel with no
  process) now sits on `common` once instead of being restated in four arms.
- **An override comes after the spread.** FileNode in document focus replaces `onBeginDrag` so a
  drag leaves focus instead of moving the widened rect; it spreads `common` first and sets its own
  `onBeginDrag` after, which JSX resolves to the later prop.
- **The terminal arm is unchanged.** It passes `onSelectPanel`, not `selectAndRaise`, because a
  terminal click is allowed to wake its session.
- Checked: `typecheck`, and the suites that read this file as text (`verify:rail` run.surface.1,
  `verify:verbs`, `verify:cloud`, `verify:tournament`) plus `verify:swarm`, all green.
