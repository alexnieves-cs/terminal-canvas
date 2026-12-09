# M881: every release is installed before it is published (IN1)

Lane IN of the user-ready run. `release.yml` gains an `install-check` job between `build` and
`publish`, one leg per chip (arm64 on `macos-latest`, x64 on `macos-15-intel`, the last hosted
Intel image, supported until 2027). `publish` needs it, so a DMG that cannot start is never
published.

Each leg, on a fresh runner that did not build the DMG:

1. Mounts the DMG read-only and copies the app out with `ditto` (what Finder's drag does), and
   checks the binary is the chip the name says.
2. Runs `scripts/install-smoke.cjs` on the copy: launchd's bare PATH, a throwaway userData and tmux
   socket, then waits for `[startup] packaged=true`, the app's own `bin/tc` launcher and an answer
   to `tc ping` over the control socket, then SIGTERM and a clean exit.
3. Installs the same DMG with `brew install --cask` from this repository's cask FILE. The release
   does not exist yet, so the cask is rewritten by `cask-bump.cjs` (this chip's real hash, zeros
   for the other) and its `url` is pointed at the local DMG with `#{version}` and `#{arch}` kept.
   It goes into a local tap (`brew tap-new --no-git`) and is installed by its full name.
4. Runs the smoke again against `/Applications/Terminal Canvas.app`, after clearing quarantine the
   way the install guide tells a person to.
5. `brew uninstall --zap` must remove both the app and the userData folder (M880's promise).

`verify:package install.1` pins the job's shape and the `needs` edge; `install.2` pins what the
smoke waits for. The job also runs on any pull request that touches the packaging paths, so this PR
proved it on both chips before merging.
