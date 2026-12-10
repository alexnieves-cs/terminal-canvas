# The Homebrew cask (M631). This repository is its own tap:
#
#   brew tap alexnieves-cs/terminal-canvas https://github.com/alexnieves-cs/terminal-canvas
#   brew install --cask terminal-canvas
#
# Pinned to the newest release. release.yml's publish job rewrites the
# version and both sha256 lines after each release (scripts/cask-bump.cjs)
# and pushes the result to main. Until 6.2.0 this was an unversioned "latest"
# cask with no hash, which plain `brew upgrade` skips, so nobody got
# the next release without `--greedy`. Pinned, `brew outdated` sees a new
# version, and `brew install` checks the download against its hash.
# verify:package cask.1-3 pin the names against the workflow that makes them.
cask "terminal-canvas" do
  arch arm: "arm64", intel: "x64"

  version "6.4.1"
  sha256 arm:   "735a5ca544cf3bea6a4baeabf6f6a3f19aec87cf8c4402ba1cc0d46e1654710c",
         intel: "a8cfb689ff9722184ddc6a893d84a581b69510867f838b027a6fd30112a5a63a"

  url "https://github.com/alexnieves-cs/terminal-canvas/releases/download/v#{version}/Terminal-Canvas-#{version}-#{arch}.dmg"
  name "Terminal Canvas"
  desc "Infinite canvas for coding agents: real terminals, attention and review"
  homepage "https://github.com/alexnieves-cs/terminal-canvas"

  # M802. Electron 44 and later need macOS 13 (Ventura).
  depends_on macos: ">= :ventura"

  app "Terminal Canvas.app"

  # M880. `brew uninstall --zap` removes what docs/guide/uninstall.md lists
  # in its step 3, and the two lists are meant to stay the same. The app's
  # whole store, the `tc` command and its control socket live under the first
  # path; the rest are what macOS keeps per bundle id. Not here, on purpose:
  # the Keychain key and the app's tmux server, which the guide covers by
  # hand. scripts/cask-bump.cjs rewrites only the version and sha256 lines,
  # so this stanza rides through every release (verify:package cask.4).
  zap trash: [
    "~/Library/Application Support/Terminal Canvas",
    "~/Library/Caches/com.alexnieves.terminal-canvas",
    "~/Library/HTTPStorages/com.alexnieves.terminal-canvas",
    "~/Library/Preferences/com.alexnieves.terminal-canvas.plist",
    "~/Library/Saved Application State/com.alexnieves.terminal-canvas.savedState",
  ]

  caveats <<~EOS
    If macOS refuses to open Terminal Canvas because it is not signed, allow it
    once in System Settings → Privacy & Security → Open Anyway, or run:
      xattr -dr com.apple.quarantine "/Applications/Terminal Canvas.app"
    Agents survive a reload when tmux is installed: brew install tmux
  EOS
end
