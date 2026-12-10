# M856: pick up what is already running (WF6)

Lane WF of the user-ready run (`docs/user-ready/PLAN.md`), the last item of the ONB chain. **Held
until after the 15 Dec launch**: it changes the setup card.

**Before.** A person who installs the app usually has work going already: an agent in a tmux pane,
a Claude Code conversation in a repository. The setup card said nothing about either. Running tmux
agents were offered only later, on the blank canvas, after the launcher was put away.

**Now.** The setup card's Sessions step has an **Already working?** box, shown only when there is
something to offer, and only once (the card shows once):

- **tmux.** "2 agents are already running in your tmux." with **Place them on the canvas**. Each
  pane is attached in its own terminal panel through `adoptCommand`, the same command the empty
  canvas uses, so closing a panel detaches and the session keeps running. Placing them spends the
  offer, so the empty canvas does not repeat it.
- **Claude Code.** One **Resume in <folder>** button per folder, at most three: the tmux panes'
  folders first, then the recent spawn folders. Each opens a terminal panel running
  `claude --resume` in that folder, which shows the CLI's own list of that folder's recent
  conversations. The app reads none of them; the person picks in the CLI.

It needs no new plumbing: the tmux read (`tmux:adoptable`), the recent folders (`spawn:recent`)
and Claude's path from the setup probes were already in the renderer. The panels open behind the
card and are there when it closes; the box says so.

**Where things live.** `src/shared/pickup.ts` (pure: the offer and its words), the Sessions step in
`Onboarding.tsx`, and the wiring in `HostOverlays` through the canvas's one spawn door.

**Checks** (`verify:onboarding`, plain tier), watched failing first (51/54, the missing module):
- `pickup.1` the offer's tmux spawns and Claude resumes, folder order, no repeats, at most three, no
  resumes without Claude, no offer with nothing to pick up;
- `pickup.2` the rendered box: the tmux sentence and button, one named Resume per folder, the
  sentence about when they open, and nothing when there is no offer;
- `pickup.3` the wiring through `onSpawn`, and the tmux offer cleared once placed.

**Not done here.** Codex has its own resume (`codex resume`); it can join the box the same way once
the support table says which CLIs have a folder-scoped picker. A plan item said "for the chosen
repo"; the card chooses no repository (the new-task sheet does), so the folders come from what is
running and what was used recently.
