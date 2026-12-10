# The path to real users (the plan)

Approved by Alex on 2026-12-09 ("fully autonomously handle it all"). Written against `main` @ `1e1ec51`
(6.4.0). The rules a lane thread follows are in [RUN.md](RUN.md); the state is the ledger,
[m800-m889-ledger.md](../build-log/m800-m889-ledger.md), not this file. The picture version is at
https://claude.ai/artifact/TicNTKXy5wBYsN5HoeTzBj.

The app has a lot in it and almost nobody using it. This plan is everything that turns "an impressive
build" into "something a stranger installs, sets up with their own agent, and keeps in their day". It has
63 items in 8 lanes and 4 waves. Every item is work Claude can do alone in the cloud. What only Alex can
do is listed once at the end and nothing in the plan waits on it, with one exception that is his own
rule: `main` moves only when he merges `dev` into it.

## 1. What "ready for real users" means

Six tests. Each is something a new person does, and each lane exists to make one of them pass.

| # | The test | Today | Lanes |
|---|---|---|---|
| 1 | **Install it in five minutes** without reading the source | Unsigned build, two ways past the warning, Homebrew cask. No release has ever been installed by a machine before it was published | IN |
| 2 | **Get a first result in ten minutes with the agent they already use** | First-run setup finds CLIs and a three-step guide follows. One agents page covers eight CLIs in a table; none has its own setup page. Only Claude Code gets everything | AG, FR, GD |
| 3 | **Fit it into the day**: start from their repo and terminal, end at a pull request | The pieces exist (the `tc` command, an editor table, `tc mcp`, recipes, phone alerts) but are not joined up or written as recipes. Search across panels has a main-side channel and no page | WF, GD |
| 4 | **Not lose work** through a crash, a quit or an upgrade | Crash guard, run marker, renderer reload and a weekly soak. No test loads an older version's saved data, and no test runs the app on a broken machine setup | RL |
| 5 | **Tell us when it breaks, and be heard** | Crash records stay on the Mac. The "send to the maintainers" toggle sends nothing because there is no address. Feedback is a palette row and an issue form | FB |
| 6 | **Find the answer themselves** | 13 guide pages, no search, no troubleshooting page, no page per agent | GD, ST |

The plan is done when each test has a check that runs by itself (a suite, a workflow or a weekly job) and
that check is green.

## 2. How the plan is run

- **Branch.** Every PR targets `dev`. `dev` arrived with PR #132 on 2026-12-09.
- **Milestones.** M800 to M889 are reserved for this plan. M800 is the setup PR. Each lane has its own
  ten: GD M810s, ST M820s, FR M830s, AG M840s, WF M850s, RL M860s, FB M870s, IN M880s.
- **CI.** A PR merges on a green `npm run check`. An item that changes what the Electron app does also
  dispatches `verify-full.yml` on its branch before it merges, because PR CI does not run those suites.
- **Critic.** A visible surface gets a fresh-context critic with `npm run shot` pictures. Anything that
  touches the outward gate, the scrubber, import inertness or credentials gets one too (CLAUDE.md).
- **Who does it.** Claude threads, one lane each, set with `echo <lane> > .git/tc-lane` once M800
  registers the lanes in `docs/streams/ownership.json`.

### The three modes

| Mark | Mode | Meaning |
|---|---|---|
| ∥ | **Parallel** | Owns its own files. Start it any time its "needs" are merged, beside anything else |
| → | **Sequential** | A step in a chain. Start it only when the item it names has merged |
| ① | **One at a time** | Holds a lock on a shared file. Only one open PR may hold that lock across all threads |

### The locks

| Lock | Files | Also held by |
|---|---|---|
| **ONB** | `shared/onboarding.ts`, `shared/first-run.ts`, `renderer/onboarding/**` | nobody else |
| **OUT** | the `outward` and `redactSecrets` caller lists, `shared/feedback.ts`, `main/telemetry.ts` | nobody else |
| **SITE** | `scripts/build-site.cjs`, `site/**`, `pages.yml` | nobody else |
| **REL** | `release.yml`, the version in `package.json`, the cask | the top-10 thread (it cuts releases today) |
| **IPC** | `shared/ipc-contract.ts`, the preload bridge, `registerIpcHandlers` | refactor M769 (rewrites the call), the window sandbox (17 Dec) |
| **CSS** | `renderer/styles.css`, the shell | the polish thread (M740 to M759) |
| **EL** | Electron and toolchain majors | refactor finding 11, Dependabot |

Before opening a PR that holds a lock, a thread checks the open PRs for that lock's files.

### Sizes

S is one PR. M is two or three. L is a small run of its own.

## 3. The lanes

"Needs" lists what must be merged first. "Wave" is when it starts (section 4).

### GD. The guide (`docs/guide/**`, `docs/assets/screens/**`)

| ID | Item | Mode | Needs | Wave | Size | Done when |
|---|---|---|---|---|---|---|
| GD1 | **A setup page per agent CLI**: Claude Code, Codex, Copilot, Gemini, OpenCode, Cursor Agent, Amp, Kimi, and "your own command". Each has install, sign in, a first check, what works in the app, known limits and fixes | ∥ | none (refreshed after AG1) | 0 | M | Install lines checked against each CLI's current docs; the Claude page walked for real in the cloud, where `claude` is signed in |
| GD2 | **Troubleshooting by exact message**: every sentence the setup, the doctor and the crash notice can say, with its cause and fix | ∥ | none | 0 | S | A person can paste an error and land on its fix |
| GD3 | **Eight workflow recipes**: bug to PR, two agents on one repo, review then commit, an overnight list, a test watcher beside an agent, a handoff, driving the canvas from Claude Code, alerts on a phone | ∥, then → WF | none for v1 | 1 | M | Each recipe was walked in the app and has its pictures |
| GD4 | **Concepts in one picture**: task, workspace, panel, worktree, Simple and Full | ∥ | none | 0 | S | One page, one diagram, linked from the index |
| GD5 | **Search, previous and next, copy buttons and heading anchors** on the docs site, with a search index built at build time (the CSP allows no CDN) | ① SITE | ST3 | 1 | M | Search finds a page by a word in its body, offline |
| GD6 | **Guide pictures regenerate on release** from `npm run shot`, so a restyle cannot leave old pictures | → | a quiet polish thread | 2 | M | A release PR carries fresh pictures without a hand step |
| GD7 | **Guide truth check**: every shortcut, setting and palette row the guide names exists in the code (plain tier) | → | GD1, GD2, GD4 | 1 | S | Renaming a setting turns `verify:meta` red until the guide follows |
| GD8 | **Privacy and security page**: what is stored where, what leaves the Mac, why the build is unsigned, what an agent can reach | ∥ | none | 0 | S | The FAQ's four safety answers have one long home |
| GD9 | **Coming from tmux, a plain terminal or another agent manager**: what maps to what | ∥ | none | 1 | S | Linked from the comparison page |

### ST. The website (`site/**`, `scripts/build-site.cjs`, `pages.yml`)

| ID | Item | Mode | Needs | Wave | Size | Done when |
|---|---|---|---|---|---|---|
| ST1 | **Landing page pass** (with /design): proof above the fold, a "works with" strip drawn from AG1's table, a download button that picks the right chip, the brew line with a copy button | ① SITE | AG1, ST4 | 1 | M | A fresh-context critic can say what the app does from the first screen |
| ST2 | **The demo opens with a one-minute tour** and ends at Install | → | FR1 | 2 | M | A visitor who clicks nothing still sees an agent ask, a jump and a review |
| ST3 | **A changelog page and a feed**, built from `docs/release-notes` | ① SITE | none | 0 | S | `/changelog/` and an Atom file are in the Pages build |
| ST4 | **Titles, descriptions, a sitemap and a social card per page**, with a Lighthouse budget in the Pages PR job | ① SITE | GD5 | 1 | S | Lighthouse scores are printed on every site PR |
| ST5 | **Link check** in the plain tier: internal links by file on every PR, outside links weekly | ∥ | none | 0 | S | A dead link in the README, guide or site is red |
| ST6 | **Pages by use**: for Claude Code users, for Codex users, for overnight runs | ① SITE | GD1, GD3, ST1 | 2 | S | Each links to its setup page and one recipe |

### FR. The first run (`renderer/onboarding/**`, `shared/onboarding.ts`, `shared/first-run.ts`, the starter)

| ID | Item | Mode | Needs | Wave | Size | Done when |
|---|---|---|---|---|---|---|
| FR1 | **The first run as a test**: a clean profile and a fake CLI, walked from launch to setup to a first reply to a review, counted in steps and seconds (`verify:first-run`) | ∥ | none | 1 | M | The count is printed nightly and a longer path is red |
| FR2 | **Setup that fixes**: each missing or signed-out CLI row has its next step as a button (copy the install line, open a shell panel on the CLI's own sign-in) and Check again | ① ONB | AG2, FR1 | 1 | M | FR1's walk passes starting from "nothing signed in" |
| FR3 | **Nothing installed still works**: a sample canvas with scripted agents, labelled as a sample, cleared in one click | ① ONB | FR2 | 1 | M | A Mac with no agent CLI reaches a working canvas |
| FR4 | **A safe first target**: a practice repository with one failing test, made in a temp folder | → | FR3 | 2 | S | The first task can be finished without touching real code |
| FR5 | **A "what's new" card** once after an update, from the release notes shipped in the app | ∥ | none | 1 | S | Shown once per version, never on a first install |
| FR6 | **Help where you are**: `?` opens the guide page for the current view, and the palette searches guide titles | → | GD5 | 2 | S | Every top-level view maps to a page |
| FR7 | **Empty views audit**: each empty page says what it is for and has one verb | ① CSS | none | 1 | S | Walked in the web build with Playwright |
| FR8 | **Keyboard-only and screen-reader walk of the first run** | ∥ | none | 1 | S | New `verify:a11y` checks for the setup and the guide card |

### AG. Agent CLIs (`shared/agent-backends.ts`, `main/backend-adapters.ts`, `main/sign-in-evidence.ts`, the handcheck)

| ID | Item | Mode | Needs | Wave | Size | Done when |
|---|---|---|---|---|---|---|
| AG1 | **One support table as data.** The guide's table, the doctor and the site's strip are all drawn from it, and `verify:meta` keeps them equal | ①, first in the lane | M800 | 0 | S | Changing a cell in one place changes all three |
| AG2 | **Sign-in evidence for every built-in CLI**: whether a sign-in exists, never its contents | → | AG1 | 1 | S | The doctor says "installed, not signed in" for each CLI that has a place to look |
| AG3 | **Weekly drift watch**: the newest release of each CLI from npm, every flag the app passes checked against its help text, an issue opened on drift. No secrets needed | ∥ | AG1 | 1 | S | The M723 kind of break (codex refusing a flag) is found by a job, not a user |
| AG4 | **Chat panels for more agents** through the ACP path that Copilot already uses: Gemini CLI, OpenCode, and a "custom ACP command" preset | → | AG1 | 2 | L | Protocol tests pass against recorded sessions. Opt-in until one real turn is seen |
| AG5 | **Codex closer to Claude**: protocol tests for the app-server door, and tokens and cost read from Codex's session files | → | AG1 | 2 | M | The cost column fills for Codex from fixtures; the door stays opt-in until one real turn is seen |
| AG6 | **A recommended preset per agent**: worktree on, the approval mode named in plain words | ∥ | AG1 | 2 | S | The spawn sheet marks one preset per CLI |
| AG7 | **State accuracy bench**: recorded output replayed, and working, idle and needs-you scored | ∥ | AG1 | 2 | M | A change that makes Claude Code or a shell read wrong is red. Other CLIs join as recordings arrive |

AG4 and AG5 need a signed-in Gemini, OpenCode or Codex for the last proof, and the cloud has none
(the proxy blocks OpenAI). They are built and tested against recordings, ship switched off, and their one
real turn joins `docs/manual/owed-checks.md`.

### WF. Fitting the workflow (`src/cli/**`, review, recipes, search)

| ID | Item | Mode | Needs | Wave | Size | Done when |
|---|---|---|---|---|---|---|
| WF1 | **`tc` on the PATH in one click**, and `tc .` opens the current folder as a task | ∥ | none | 2 | S | A new shell runs `tc status` after one button |
| WF2 | **The loop ends at a pull request**: walk start, review, commit, push and PR as a new user, with and without `gh` signed in, and close each gap. The PR body comes from the task's evidence | → | FR1 | 2 | M | FR1's walk is extended to a PR against a local remote |
| WF3 | **Search across every panel's output** (backlog 16; `scrollback:search` exists in main and no page uses it) | ① CSS | none | 2 | M | `⌘⇧F` finds a line in a panel that is off screen |
| WF4 | **A repository carries its own setup**: presets, setup commands and checks in the repo, written by `tc init`, inert until a person reads them | → | audit of `repo-setup` | 2 | M | A clone of a prepared repo offers its setup and starts nothing by itself |
| WF5 | **Six starter workflows** shipped as data: bug fix with tests, a second agent reviews, an overnight list, a dependency update, a docs sweep, a PR review | ∥ | none | 2 | M | Each opens from the palette and runs against the fake CLI |
| WF6 | **Pick up what is already running**: the first run offers existing tmux sessions and recent Claude sessions for the chosen repo | ① ONB | FR3 | 2 | S | A person with sessions open sees them offered once |
| WF7 | **Alerts where they already look**: a webhook the person supplies, through the outward gate | ① OUT | FB1 | 2 | S | A needs-you alert reaches a test endpoint, scrubbed and counted |
| WF8 | **MCP setup for more clients**: copy-ready config for Claude Code, Codex, Cursor, VS Code and Gemini CLI, in the guide and in Environment | ∥ | none | 1 | S | Each snippet is checked against that client's current docs |
| WF9 | **Editor handoff check**: opening at file and line verified for every editor in the table | ∥ | none | 2 | S | A plain-node check per editor's arguments |

### RL. Reliability (`main/**`, the soak, `verify:reliability`)

| ID | Item | Mode | Needs | Wave | Size | Done when |
|---|---|---|---|---|---|---|
| RL1 | **A red night files itself**: a failed `verify-full` opens or updates one issue with the failing check ids | ∥ | none | 0 | S | No red night goes unseen for a day |
| RL2 | **Upgrade test**: saved data from 6.0 through 6.4 loads in the current build with nothing lost | ∥ | none | 1 | M | Fixtures cut from the release tags, in the plain tier |
| RL3 | **Hostile setup suite**: a slow login shell, no git, no tmux, an old tmux, a non-UTF-8 locale, a read-only home, a full disk, no network, a 100,000-file repo, paths with spaces and accents | ∥ | none | 1 | L | Each case ends in a sentence that names the fix, never a blank window |
| RL4 | **The crash notice offers the previous canvas** from the snapshots the app already keeps | → | FB1 | 1 | S | One click restores the last good layout |
| RL5 | **A memory cap for terminals** (backlog 64) and an idle energy budget | → | refactor M770 | 2 | M | Fifty terminals stay under a pinned figure in the soak |
| RL6 | **Soak limits re-pinned** from three weekly runs, and a second soak profile with agents, review and workflows | → | the runs of 13, 20 and 27 Dec | 2 | S | Limits come from measurements, as `docs/reliability.md` asks |
| RL7 | **Dependabot triage**: minors weekly on green, each major alone with a full Electron run | ① EL | #132 | ongoing | S each | No dependency PR sits red for a week |
| RL8 | **A slow-Mac figure**: the perf suite at four times CPU throttle, printed nightly | ∥ | none | 2 | S | A budget exists for an older Mac |

### FB. Crash reports and feedback (`shared/feedback.ts`, `main/crash-guard.ts`, `.github/**`)

No server and no secret anywhere in this lane. The app never sends anything by itself: it prepares a
draft, the person reads it and sends it.

| ID | Item | Mode | Needs | Wave | Size | Done when |
|---|---|---|---|---|---|---|
| FB1 | **Report a crash without a server**: the reopen notice gets "Report this", which opens a prefilled issue holding the scrubbed crash record | ① OUT | none | 1 | M | Critic-reviewed; the count of replaced secrets is shown before sending |
| FB2 | **A crash fingerprint in the title**, and a workflow that links duplicates | → | FB1 | 1 | S | Two reports of one crash end up on one issue |
| FB3 | **Diagnostics export shows what is in it** before it is written | ① OUT | FB1 | 1 | S | The preview lists every file and its scrub count |
| FB4 | **Issue intake**: labels by form, a reply that asks for the version when it is missing, `SUPPORT.md`, a pinned known-issues list | ∥ | none | 0 | S | A new issue is labelled within a minute |
| FB5 | **A weekly feedback digest in the repo**: themes, counts and what shipped in answer, and a "you asked" section in release notes | ∥ | the launch | ongoing | S each | One file per week under `docs/feedback/` |
| FB6 | **One quiet ask** after the first reviewed task, never modal and never twice | ① ONB | FR1, FR3 | 1 | S | It opens the same draft as "Prepare feedback" |
| FB7 | **An opt-in usage summary** on a feedback draft, from the usage log the app can already keep on the Mac, shown in full first | ① OUT | FB1 | 2 | S | Nothing is attached unless the box is ticked |
| FB8 | **"Was this page helpful?"** on every guide page, to a prefilled issue | ① SITE | GD5 | 1 | S | The issue names the page |
| FB9 | **A public roadmap page** built from the milestones, and ten starter issues for contributors | ∥ | none | 1 | S | Linked from the README and the site |

### IN. Install and release (`release.yml`, the cask, `main/update-check.ts`)

| ID | Item | Mode | Needs | Wave | Size | Done when |
|---|---|---|---|---|---|---|
| IN1 | **Every release is installed before it is published**: both DMGs mounted, copied, launched and answered on Mac runners, and `brew install --cask` from the tap | ① REL | none | 1 | M | A build that cannot start cannot be published |
| IN2 | **Build provenance**: GitHub artifact attestations on the DMGs, and the verify command on the install page | ① REL | IN1 | 1 | S | `gh attestation verify` passes on a release file |
| IN3 | **An update in two clicks**: the notice says what is new, offers the right download for this Mac and the brew line, and the first run asks once whether to check at launch | ① ONB | FR2 | 1 | S | A person on an old version sees one notice with one action |
| IN4 | **Uninstall and reset**: a guide page, a `zap` stanza in the cask, and "Reset app data" in the palette behind a confirmation | ∥ (docs), ① REL (cask) | none | 0 | S | The app can be removed without leaving data behind |
| IN5 | **The release train**: `dev` collects, and a release PR to `main` is prepared with notes written for users and an upgrade note | ① REL | #132 | ongoing | S each | Each release is one merge for Alex |
| IN6 | **A Linux preview build** (AppImage and deb). The app already runs on Linux in CI; the shortcuts need a modifier decision | → | RL3, FR1 | 3 | L | A Linux download installs and passes FR1's walk |

M800, the setup PR, is the 63rd item: it registers the lanes, starts the ledger
(`docs/build-log/m800-m889-ledger.md`, linked from CLAUDE.md so `verify:meta ledger.1` stays green) and
copies this plan into `docs/user-ready/`.

## 4. The order

Dates are targets set by the order of the work and the release train. Each release needs Alex's merge of
`dev` into `main`.

| Wave | When | Theme | Ships as | Items |
|---|---|---|---|---|
| **0** | 10 to 14 Dec | **Launch-safe.** Docs, site and repo automation only. Nothing changes what the app does | A `dev` to `main` merge before the launch (the Pages site builds from `main`) | M800, AG1, GD1, GD2, GD4, GD8, ST3, ST5, FB4, RL1, IN4 |
| **1** | 15 to 21 Dec | **Hear and fix.** Reports, the first run, install proof | 6.4.x for launch bugs, then 6.5.0 | FR1, FR2, FR3, FR5, FR7, FR8, AG2, AG3, FB1, FB2, FB3, FB6, FB8, FB9, RL2, RL3, RL4, IN1, IN2, IN3, GD3, GD5, GD7, GD9, ST1, ST4, WF8 |
| **2** | 4 to 29 Jan | **Fit the workflow.** More agents, the PR loop, search, starter workflows | 6.6.0 | WF1 to WF7, WF9, AG4 to AG7, FR4, FR6, GD6, ST2, ST6, RL5, RL6, RL8, FB7 |
| **3** | February | **Reach.** | 7.0.0 | IN6, and whatever the feedback digest ranks highest |
| always | from 15 Dec | | | FB5, RL7, IN5 |

### What can run at once

| Wave | Threads at once | Who holds what |
|---|---|---|
| 0 | 5 | Setup and agents (M800, AG1) · Guide (GD1, GD2, GD4, GD8) · Site (ST3, ST5) · Repo automation (FB4, RL1) · Install docs (IN4) |
| 1 | 7 | First run (the ONB chain) · Agents (AG2, AG3) · Reports (the OUT chain) · Site (the SITE chain) · Guide (GD3, GD7, GD9, WF8) · Reliability (RL2, RL3) · Release (IN1, IN2, IN5) |
| 2 | 6 | Workflow · Agents · Site · Guide · Reliability · Reports |
| 3 | 2 | Linux preview · the feedback queue |

### The three chains that set the pace

Everything else is parallel. These three are sequential because each shares one set of files.

1. **ONB (the first run):** #132 → M800 → AG1 → AG2 → FR2 → FR3 → IN3 → FB6 → WF6. FR1 runs beside AG1
   and AG2 and must land before FR2.
2. **OUT (what leaves the Mac):** FB1 → FB2 → FB3 → RL4 → FB7 → WF7. Each step gets a critic.
3. **SITE (the website):** ST3 → GD5 → ST4 → FB8 → ST1 → ST6.

## 5. Work other threads own (referenced, not repeated)

| Work | Owner | How it touches this plan |
|---|---|---|
| The `dev` branch (#132) | Top-10 thread | Everything waits for it |
| Refactor audit, M762 to M770 | "Audit and refactor the whole codebase" | M769 holds the IPC lock. RL5 follows M770. M763 and M764 are safety fixes this plan relies on |
| Window sandbox, 17 Dec | Top-10 thread | Holds the IPC lock while open |
| Launch watch, from 15 Dec | Top-10 thread | Its daily findings feed FB5 |
| Soak reading, 13 Dec | Top-10 thread | RL6 uses its figures |
| UI polish, M740 to M759 | "Keep developing and polishing the app" | Shares the CSS lock with FR7 and WF3 |

## 6. Left out, because only Alex can do it

None of the 63 items waits on these.

- Merging `dev` into `main` (his rule; it is what ships a release and what updates the Pages site).
- Apple signing and notarization. IN2's attestations are the stand-in until then.
- A maintainers' crash address (a Sentry DSN). FB1 is the stand-in.
- Repo settings: the Website field, the social preview, Discussions, the default branch, stale branches.
- Repo secrets for real agent turns (Claude, OpenAI, Copilot tokens). AG4 and AG5 ship switched off until one real turn is seen.
- Posting the launch and answering in his own name.
- Deploying anything to a public host, and turning multiplayer on (held until after the launch).

## 7. Risks

| Risk | What the plan does |
|---|---|
| The launch brings bugs faster than the lanes move | Wave 1 starts with FB1, FB4 and RL1, so reports arrive in a usable shape. 6.4.x patches come first |
| Seven threads collide on shared files | The locks in section 2, and M800 registers file ownership for the edit hook |
| An agent CLI changes under the app | AG3 finds it weekly; AG1 means one place to correct |
| Docs drift from the app again | GD7 (names), GD6 (pictures), AG1 (the table), ST5 (links) |
| Guide and site fixes do not reach the site | The site builds from `main` only. Wave 0 is packaged as one merge for Alex before 15 Dec |
| Building for users who have not arrived | Wave 3 is left open on purpose and is filled from FB5's digest |
