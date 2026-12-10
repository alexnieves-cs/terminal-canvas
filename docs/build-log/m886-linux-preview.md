# M886: a Linux preview build (IN6)

Lane IN of the user-ready run. Three things, as the plan names them: an AppImage and a .deb built
in CI as a preview, the shortcut modifier decided and written down, and FR1's first-run walk
passing on Linux, on the installed app.

## The build

`build/linux-config.cjs` holds the Linux targets (AppImage and deb, x64), import-free like
`builder-config.cjs`; `electron-builder.config.cjs` adds it under `linux`, which electron-builder
reads only on a Linux host, so the Mac build is untouched. The binary is `terminal-canvas`, the
.deb's maintainer is the GitHub no-reply address (a .deb needs one with an address; no personal
address goes into a package), and it recommends `tmux` and `git`.

`.github/workflows/linux-preview.yml` runs on Ubuntu for a pull request that touches the build
or the Linux code, on every push to `dev`, and by hand. It builds both files with
`--publish never`, keeps them as the run's artifacts for 14 days, then:

1. installs the .deb with `apt`, walks FR1 against `/opt/Terminal Canvas/terminal-canvas`,
   removes it and checks it is gone;
2. extracts the AppImage (the runner has no FUSE) and walks FR1 against its payload.

`scripts/lib/real-app.cjs` learned `TC_APP_BINARY`: launch an installed binary, which carries
its own `app.asar`, instead of Electron with this checkout's path. Nothing is published:
`release.yml` builds no Linux file (`verify:linux linux.preview.2`) until the plan says so.

## Watched red: FR1 on Linux

The walk was run first, unchanged, on Linux under a virtual display. It got to a reviewed task
in 9 steps, but `fr-walk.signin.1` was red: the setup card's Claude row never said "no sign-in
found" on a clean HOME. The cause was in main, not the card: `panel-handlers.ts` handed
`sign-in-evidence.ts` a `keychainHas` that answers `undefined` off a Mac, and the table reads an
unanswered keychain as "not looked", never `none`. So on Linux every CLI with a keychain item
(Claude Code, Copilot, Cursor) could never be shown as signed out, and a new person was never
told to sign in. Off a Mac the probe is no longer handed over at all: Claude Code keeps its Linux
sign-in in `~/.claude/.credentials.json`, which the table already checks. After the fix the walk
is 11 of 11 from source and 11 of 11 on the packaged app (`release/linux-unpacked`), both run
here before CI.

## The modifier

The decision, in `src/shared/linux-keys.ts`:

- outside a terminal or text field, **Ctrl does what ⌘ does**;
- inside one, Ctrl is the shell's or the field's (Ctrl+C is SIGINT), so **Ctrl+Shift** stands in
  for ⌘, and a chord that already holds ⇧ is reached from outside the field;
- **copy and paste are Ctrl+Shift+C and Ctrl+Shift+V everywhere**, the Linux terminal convention;
- the **Super** key is never used: GNOME, KDE and tiling window managers keep it.

It is the rule the hosted tab has used off a Mac since M610, without the browser's ⌥ swap.

Measured first, in Electron 43 on Linux under Xvfb with a menu and a page: the page sees a keydown
before the menu; a key the page prevents never reaches a menu accelerator; a key a text field
handles natively (Ctrl+Z, Ctrl+Shift+V) does not reach the menu either. So:

- `src/main/menu.ts` keeps its Ctrl accelerators on Linux, except Copy and Paste, which become
  Ctrl+Shift+C and Ctrl+Shift+V. Inside xterm, Ctrl+C is xterm's (it prevents the key) and stays
  SIGINT.
- `src/renderer/linux-keys.ts`, installed in `main.tsx` before React, puts every other Ctrl chord
  in ⌘ space and dispatches it on the same target, as `host-chrome.ts` does for a hosted tab. The
  four chords only the menu answers (Undo, Redo, New panel, Flip; `MENU_ONLY`) are left for the
  menu outside a field. It skips a hosted tab and untrusted events.
- Settings, Keyboard prints every chord in Ctrl words on Linux, with the rule in one sentence.

## Found on the way: a packaged `tc` that could not start

`release.yml` runs on this PR (it touches the builder entry), and its Mac build went red on
`verify:packaged tc.1` and `kits.2`: `tc.js` requires `./chunks/repo-setup-*.js`, a chunk the
bundler split out after WF4 (M854) made main and the CLI share `repo-setup`, and only `tc.js`
itself was unpacked from the asar. So on `dev` every packaged `tc` died on MODULE_NOT_FOUND.
`asarUnpack` now takes `out/main/chunks/**` too (`verify:package cli.2`); reproduced and fixed on
the Linux package here, and `linux-preview.yml` runs the installed `tc` after the .deb installs.

## Known gaps (the guide page lists them)

Labels outside Settings, Keyboard still print ⌘; a ⌘-click still reads `metaKey`; an override of
a menu-only chord keeps its default on Linux; x64 only; no repository and no updates; "this Mac"
on the setup card. The desktop entry's window class is electron-builder's default.

## Checks

`verify:linux` (plain tier): the targets and the maintainer, the builder entry, the workflow
(no publish, both files kept, both walks, the install path), `release.yml` building no Linux file,
`TC_APP_BINARY`, the modifier's cases, `MENU_ONLY` read back from the menu's own accelerators, the
menu's Copy and Paste, the Keyboard page's labels, the sign-in row off a Mac, and the guide page.
The installed walks are `linux-preview.yml`'s. The guide page is `docs/guide/linux.md`.
