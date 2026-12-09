# M815 — Coming from tmux, a terminal or another agent manager (GD9)

**Lane:** GD (the guide), user-ready plan. **Status:** finished 2026-12-09.

## What landed

`docs/guide/coming-from.md`: three tables (a plain terminal, tmux, another agent manager) that
map a habit to what the app calls it, linked from the comparison page and the guide's index.

## Facts checked in code

- The app's tmux runs on a socket of its own and never resizes or kills a person's sessions
  (`main/tmux-args.ts`).
- Sessions already running in a person's tmux are offered on an empty canvas with
  "1 agent is already running in your tmux" and **Put them on the canvas**
  (`shared/tmux-adopt.ts`, `canvas/HostOverlays.tsx`); closing such a panel detaches.
- `synchronize-panes` maps to **Broadcast input to …** (`palette/commands`), pane moves to the
  `⌘←` family (`shared/shortcuts.ts`).
