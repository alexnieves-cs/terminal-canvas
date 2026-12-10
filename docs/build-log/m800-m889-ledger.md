# The user-ready run (M800–M889): ledger

The state of [the plan](../user-ready/PLAN.md). A lane thread changes its own rows in the same PR that
does the work: `open` when the PR is up (with its number), `done` when it is merged to `dev`. Rules:
[RUN.md](../user-ready/RUN.md).

Status words: `todo`, `open #N`, `done #N`, `held` (with the reason).

| Item | What | Mode | Needs | Wave | Status |
|---|---|---|---|---|---|
| M800 | Run setup: lanes, ledger, plan in the repo | ① | the `dev` branch | 0 | done #139 |
| GD1 | A setup page per agent CLI | ∥ | none (refreshed after AG1) | 0 | done #147 |
| GD2 | Troubleshooting by exact message | ∥ | none | 0 | done #147 |
| GD3 | Eight workflow recipes | ∥, then → WF | none for v1 | 1 | done #147 |
| GD4 | Concepts in one picture | ∥ | none | 0 | done #147 |
| GD5 | Search, previous and next, copy buttons and heading anchors | ① SITE | ST3 | 1 | done #164 |
| GD6 | Guide pictures regenerate on release | → | a quiet polish thread | 2 | todo |
| GD7 | Guide truth check | → | GD1, GD2, GD4 | 1 | done #147 |
| GD8 | Privacy and security page | ∥ | none | 0 | done #147 |
| GD9 | Coming from tmux, a plain terminal or another agent manager | ∥ | none | 1 | done #147 |
| ST1 | Landing page pass | ① SITE | AG1, ST4 | 1 | done #186 |
| ST2 | The demo opens with a one-minute tour | → | FR1 | 2 | done #189 |
| ST3 | A changelog page and a feed | ① SITE | none | 0 | done #141 |
| ST4 | Titles, descriptions, a sitemap and a social card per page | ① SITE | GD5 | 1 | done #182 |
| ST5 | Link check | ∥ | none | 0 | done #152 |
| ST6 | Pages by use | ① SITE | GD1, GD3, ST1 | 2 | done #187 |
| FR1 | The first run as a test | ∥ | none | 1 | done #192 |
| FR2 | Setup that fixes | ① ONB | AG2, FR1 | 1 | done #196 |
| FR3 | Nothing installed still works | ① ONB | FR2 | 1 | done #196 |
| FR4 | A safe first target | → | FR3 | 2 | done #196 |
| FR5 | A "what's new" card | ∥ | none | 1 | todo |
| FR6 | Help where you are | → | GD5 | 2 | todo |
| FR7 | Empty views audit | ① CSS | none | 1 | todo |
| FR8 | Keyboard-only and screen-reader walk of the first run | ∥ | none | 1 | held #179: the walk is done and the whole run works by keyboard; five faults found (focus behind the card, Tab misses Start task, two Copy buttons, no current step, silent step change), see m831 log; the Copy buttons are fixed in M832 (#196), four remain |
| AG1 | One support table as data | ①, first in the lane | M800 | 0 | done #145 |
| AG2 | Sign-in evidence for every built-in CLI | → | AG1 | 1 | done #196 |
| AG3 | Weekly drift watch | ∥ | AG1 | 1 | done #151 |
| AG4 | Chat panels for more agents | → | AG1 | 2 | done #207 |
| AG5 | Codex closer to Claude | → | AG1 | 2 | done #207 |
| AG6 | A recommended preset per agent | ∥ | AG1 | 2 | todo |
| AG7 | State accuracy bench | ∥ | AG1 | 2 | done #169 |
| WF1 | `tc` on the PATH in one click | ∥ | none | 2 | todo |
| WF2 | The loop ends at a pull request | → | FR1 | 2 | todo |
| WF3 | Search across every panel's output | ① CSS | none | 2 | todo |
| WF4 | A repository carries its own setup | → | audit of `repo-setup` | 2 | todo |
| WF5 | Six starter workflows | ∥ | none | 2 | todo |
| WF6 | Pick up what is already running | ① ONB | FR3 | 2 | done #196 |
| WF7 | Alerts where they already look | ① OUT | FB1 | 2 | todo |
| WF8 | MCP setup for more clients | ∥ | none | 1 | held: guide half done #147; the Environment report half changes the app, so it waits for the launch freeze to lift |
| WF9 | Editor handoff check | ∥ | none | 2 | held #180: the checks are done; a path with # or ? breaks the editor URL door, see m850 log |
| RL1 | A red night files itself | ∥ | none | 0 | done #150 |
| RL2 | Upgrade test | ∥ | none | 1 | done #153 |
| RL3 | Hostile setup suite | ∥ | none | 1 | held #176: the suite is done; six setups fail today (old tmux, C locale, read-only data folder, full disk, no network, and on a Mac a 100,000-file repository), see m862 log |
| RL4 | The crash notice offers the previous canvas | → | FB1 | 1 | todo |
| RL5 | A memory cap for terminals | → | refactor M770 | 2 | todo |
| RL6 | Soak limits re-pinned | → | the runs of 13, 20 and 27 Dec | 2 | todo |
| RL7 | Dependabot triage | ① EL | #132 | ongoing | todo |
| RL8 | A slow-Mac figure | ∥ | none | 2 | done #183 |
| FB1 | Report a crash without a server | ① OUT | none | 1 | done #197 |
| FB2 | A crash fingerprint in the title | → | FB1 | 1 | done #198 |
| FB3 | Diagnostics export shows what is in it | ① OUT | FB1 | 1 | todo |
| FB4 | Issue intake | ∥ | none | 0 | done #146 |
| FB5 | A weekly feedback digest in the repo | ∥ | the launch | ongoing | todo |
| FB6 | One quiet ask | ① ONB | FR1, FR3 | 1 | done #196 |
| FB7 | An opt-in usage summary | ① OUT | FB1 | 2 | todo |
| FB8 | "Was this page helpful?" | ① SITE | GD5 | 1 | done #185 |
| FB9 | A public roadmap page | ∥ | none | 1 | done #165 |
| IN1 | Every release is installed before it is published | ① REL | none | 1 | done #171 |
| IN2 | Build provenance | ① REL | IN1 | 1 | done #171 |
| IN3 | An update in two clicks | ① ONB | FR2 | 1 | done #196 |
| IN4 | Uninstall and reset | ∥ (docs), ① REL (cask) | none | 0 | done #140 |
| IN5 | The release train | ① REL | #132 | ongoing | todo |
| IN6 | A Linux preview build | → | RL3, FR1 | 3 | todo |

## Notes

- 2026-12-09: Alex approved the whole plan. `dev` exists (#132). Wave 0 is docs, site and repo automation only, so nothing changes what the app does before the 15 Dec launch.
- **AG7 follow-ups (lane AG):** M849 (#212) replaced the bench's hand-written Claude Code session with real TUI recordings; M809 reads Claude Code's permission ask off the screen, so it shows as needs-you when drawn rather than 6 s later (log m809-claude-ask-on-screen.md).
- **Held for the launch freeze (changes what the app shows; picked up after 15 Dec):** M845, a shell's end mark settles a panel idle at once (found by AG7; written, kept as a patch by the plan thread); WF8's Environment-report half; IN4's "Reset app data" palette row; the Cursor preset's command (`cursor-agent`, where Cursor's newer docs say `agent`).
- **Lane FB's OUT items (FB1 M872, FB2 M873, FB3 M874) and RL4 M865** are draft pull requests stacked in that order, each held until after the launch; the orchestrator says when to mark them ready.
- The Pages site builds from `main`. Wave 0 reaches the site when Alex merges `dev` into `main`.
