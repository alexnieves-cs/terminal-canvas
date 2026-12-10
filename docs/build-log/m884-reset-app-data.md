# M884: "Reset app data…" in the palette (IN4's held row)

Lane IN of the user-ready run, the last part of IN4 (the guide page and the cask's `zap` landed as
M880, #140). Changes what the app does, so it is held for the launch freeze. The plan thread lifted
the IPC lock for this one change; in the end it needed no new channel.

**The check first.** `verify:reset-data` (plain tier) was written before the code and watched red
(`src/shared/reset-data.ts does not exist`, 0/8), then green.

## What it does

- **The row:** type **Reset app data…** in the palette (`manage.reset-app-data`). It is hidden at
  rest: a row this final is found by typing, never offered in the list a person scrolls. It is not a
  verb on purpose, so no agent line or workflow node can reach it.
- **The channel:** it reuses `canvas:request-reset` with `{ what: 'app-data' }`. Main reads only that
  exact word as the app-data reset; anything else is the canvas reset the channel always ran. No new
  channel, so `npm run ipc:list` is unchanged.
- **Main's dialog** (`bootstrap/menu-actions.ts`, beside Reset canvas): "Reset all app data?",
  Cancel the default, the verb "Reset App Data". It says what goes (workspaces, settings, saved
  credentials, transcripts, snapshots, pictures, task lanes; the folder by path; the macOS
  preferences, caches and window state), that running panels stop, that it cannot be undone, and what
  stays (repositories and branches, the agent CLIs, the Keychain item), pointing at the Uninstall page.
- **Nothing is removed while the app runs.** Every store holds its file and flushes it on quit, so a
  folder removed under a running app comes back half written. A yes turns off "keep agents running
  after quit" (the records that would reattach them are about to go), relaunches with
  `--tc-reset-data` and quits through the ordinary sequence. The next process removes the paths in
  `main/index.ts` after the instance lock and before `createStores` opens a file, then starts as a
  first run.
- **The flag alone never wipes** (asked by the plan thread's review). A script, an alias, a launcher
  or a later relaunch that copies argv can carry `--tc-reset-data` with nobody having said yes. So
  the yes also writes `.tc-reset-requested` (the time) into userData before the relaunch, and the
  launch wipes only when the flag AND a marker under two minutes old are both there
  (`resetDecision`, pure). The marker is one-shot: it goes with the wipe, and a missing, stale,
  future or unreadable one logs one line and removes nothing. If the marker cannot be written, the
  app does not restart at all.
- **The dialog says uncommitted work goes.** Task lanes are git worktrees under userData, so
  uncommitted changes in one are lost while its branch stays; the dialog's first paragraph and the
  guide both say so.
- **What it removes is the guide's step 3 and the cask's `zap`, exactly**
  (`src/shared/reset-data.ts`; `reset-data.paths.1` compares all three). An unpackaged build removes
  only its own userData: it runs as Electron's bundle, so the per-bundle-id folders would belong to the
  installed app.

## Checks

`paths.1` (the list equals the cask's zap and the guide names each), `paths.2` (the bundle id is
the build config's appId), `paths.3` (unpackaged: userData only), `paths.4` (nothing outside
`~/Library/`), `dialog.1` (the words, Cancel default, no dash), `wipe.1` (run for real in a
throwaway home: nothing without the flag; with it and a fresh marker, the five paths go and a neighbouring file stays),
`dialog.2` (uncommitted lane changes named, in the dialog and the guide), `marker.1` (only a fresh
marker with the flag wipes; missing, stale, future and garbled do not), `wipe.2` (run for real: the
flag with no marker, then with a stale one, removes nothing and spends the stale marker; both watched
red before the marker existed), `wire.1` to `wire.3` (main's dialog, then the marker, then relaunch and quit with no removal in that file; the wipe
before `createStores`; the row on the existing channel).

`docs/guide/uninstall.md`'s "Start fresh without uninstalling" now names the row first and keeps the
by-hand way, which can be undone. `verify:palette` stays 199/199 (the row is hidden at rest, inside
`palette.rest.1`'s budget), `verify:package` 30/30.

Not proven here: the relaunch on a real Mac. `verify-full` runs the Electron tier, but no suite
confirms the dialog by clicking. A step for `scripts/handcheck-steps.cjs` is the follow-up once the
freeze lifts (that file is lane AG's).
