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

  version "6.4.0"
  sha256 arm:   "6436a944e7eca572f9374e2e7344b3b7dc51aa1ba666f093df77927c917fcf5d",
         intel: "597247f1a509c9fe80a56991fd8da0a6bbeabacdea264e5770deb17137440e99"

  url "https://github.com/alexnieves-cs/terminal-canvas/releases/download/v#{version}/Terminal-Canvas-#{version}-#{arch}.dmg"
  name "Terminal Canvas"
  desc "Infinite canvas for coding agents: real terminals, attention and review"
  homepage "https://github.com/alexnieves-cs/terminal-canvas"

  app "Terminal Canvas.app"

  zap trash: [
    "~/Library/Application Support/Terminal Canvas",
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
