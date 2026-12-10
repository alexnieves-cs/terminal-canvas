# M883: an update in two clicks (IN3)

Lane IN of the user-ready run (`docs/user-ready/PLAN.md`), on the ONB chain after FR3. **Held until
after the 15 Dec launch**: it changes what the app shows.

**Before.** A newer release showed twice, as a link in the zoom bar and as a line under the
launcher, and both only opened the release page. There a person had to know which of two DMGs
fits their Mac. A fresh install also asked GitHub for releases at its first launch, before the
person had seen the setup card.

**Now.**

- **One notice, one action.** A corner card (a region, never a dialog; it takes no focus) says
  "Terminal Canvas 6.5.0 is out", lists the release's first three notes, and has one primary
  button: **Download for Apple silicon** or **Download for Intel**, which opens that DMG through
  main's link door. A release with no DMG for this chip offers **Open the release page**, never the
  other chip's build. Under it: "Installed with Homebrew?" and `brew upgrade --cask
  terminal-canvas` with a Copy button. **Not now** sets it aside for that version only, so the
  next release is heard. The zoom bar and the launcher no longer repeat it.
- **Main picks the DMG.** `checkForUpdate` takes `process.arch` and picks the asset named
  `-arm64.dmg` or `-x64.dmg` (the names release.yml and the cask use), only from a github.com url.
  The notes are the body's list items as plain words: links reduced to their text, emphasis
  dropped, each line capped. The body is shown as text, never rendered as markup.
- **The first run asks once.** The setup card's Sessions step has a checkbox, "Check for a new
  version when the app opens", showing the setting (`update.checkOnLaunch`, still on by default,
  M474) and writing it on each toggle. The launch check now waits until setup is done or skipped,
  so a fresh install asks nothing until the card is answered.

**Where things live.** `src/shared/update-notice.ts` (pure: chip words, the DMG pick, the notes,
`noticeFor`), `src/main/update-check.ts` (the answer carries `notes` and `download`),
`src/renderer/session/UpdateNotice.tsx` (the notice and its host, which owns the launch check that
moved out of `useShellReads`).

**Checks** (`verify:onboarding`, plain tier), all watched failing first (43/50, the build of the
missing notice failing the rest):
- `update.check.1` the answer carries three notes and this chip's DMG; an unknown chip, a missing
  DMG or an off-site url gives none;
- `update.notice.1` the action's words per chip, the release-page fallback, the brew line, and no
  notice for current, could-not-check, no answer or a set-aside version;
- `update.notice.2` the rendered notice: a region, the notes as a list, one primary button, the
  brew line with a named Copy, Not now;
- `update.notice.3` one notice: the overlays draw the host, the zoom bar gets nothing, the launcher
  has no line, the action goes through `links.open`;
- `update.ask.1` the Sessions checkbox, the setting write, and the launch check waiting for setup.

**Not done here.** The zoom bar's `updateNewer` prop is now always null; removing it is lane E's
file (request Q-012). The notice is not yet in a shot scene; the first-run walk does not reach it
because no suite may fetch the real feed (`verify:meta update.1`).
