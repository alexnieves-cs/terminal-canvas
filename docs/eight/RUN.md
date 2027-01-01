# The One zoom run (M1000 and up): Terminal Canvas 8

Alex, 23 December 2026: *"I need you to plan and think out how you as a primary orchestrator can have
dozens of swarms and threads running that are all highly developing the application"*, then *"change the
design to be more agentic"*, *"make it inspired by the design of like google stitch and google gemini
products"*. The same day Alex approved **waves 0 and 1**. Alex opened **wave 2** on 2026-12-24, after trying the practice room.
The 8.0.0 release needs Alex's own yes.

**The product in one sentence.** Say a goal; a lead staffs a room of agents that build, break, fix and
read each other's work in front of you, and you step in anywhere or accept what is proven.

## What it is

One zoom, four levels, one continuous camera:

1. **Floor.** Every room. Agents hand work over, and move between rooms when the lead lends them.
2. **Room.** Each agent's live screen in the middle, the lead's plan on the left, what the agents say to
   each other and what needs you on the right. **There is no board of cards.**
3. **Screen.** One agent, full size. Tell it something, or take over its terminal and hand it back.
4. **Proof.** The receipt: what was asked, what changed, who built, broke, fixed and read it.

**The agents run the work; the person steers.** One agent builds. A different one tries to break it. The
builder fixes it. A third reads it cold. Then you, or the room's rule, accept. The lead plans, hires and
lends, says why in one line, and every one of its moves has Undo. Each room has one setting: *Ask me*,
*Ask if risky*, *Go ahead*. A room pauses when two things wait for you.

**The look.** The prototype in [prototype/](prototype/) is the reference: serve the folder
(`npx http-server docs/eight/prototype` or any static server) and use it before you build a surface. Light by default and dark, following the
system. A dotted endless canvas with slow color that comes from what the agents are doing (blue building,
violet checking, amber needs you, green done, red failed). Google Sans Flex and Google Sans Code. Large
round shapes, one prompt bar with a moving color ring, agents as lettered shapes with a state ring, the
lead as a liquid orb. No Google logos and no Google product names in the app.

It replaces three choices from 7.0.0 on purpose: Decisions as the home page, the dark-only look, and "no
glow". The watch on the back of the window stays.

The prototype's data is invented. **The app shows only what it recorded.** An agent that says nothing
shows nothing; unknown is a word we show.

## Branches and the switch

Every lane works on its own thread branch and opens pull requests against **`dev`**. Never `main`.
Everything new sits behind one setting, `labs.oneZoom`. The lead turned it on for everyone on `dev` in M1407; off is the canvas, and it stays in the View menu.
With it off, the app must look and behave exactly as 7.0.0 does, except that rooms with work go on behind it (M1408). Small pull requests, several a day, beat
one large one.

## Merging

Merge your own pull request when **both `verify` and `line` are green**. GitHub does not require `line`, so this
rule is what holds it. The branch name starts with `claude/`, and the description carries these three lines as plain text (`line` ignores a code block):

```
Lane: ZX
Broke it: <who> @ <commit>: <what they found>
Read it: <who> @ <commit>: <what they found>
```

Two different reviewers, neither of them the builder. Write only what they really said: `line` cannot tell a true record from an
invented one. A pull request that changes only Markdown or pictures under
`docs/` needs just the lane; the ownership map and the prototype count as code. After a review, bring `dev` in
with a merge; a rebase or an amend loses the reviewed commit. `npm run eight` shows every lane and whether
`dev` is green, and `npm run eight -- pr <number>` gives the `line` verdict early.

## Waves

| Wave | What | Threads | The gate |
|---|---|---|---|
| 0 Ground | Split what everyone would collide on; build the shared parts | 5 | The app is unchanged with the switch off, and the files are split |
| 1 One real room | One goal, worked by real agents, end to end | 5 | A real task goes from a goal to accepted, and Alex tries it |
| 2 Everything | Every surface of the design | 12 | Every lane done, one full Mac run green |
| 3 Finish | Security, access, long runs, the old pages, the guide, release | 6 | Alex says ship |

### Wave 0 lanes

| Lane | What | Brief |
|---|---|---|
| ZS | Split the styling | [ZS](lanes/ZS.md) |
| ZC | Split the canvas, move the camera out of React | [ZC](lanes/ZC.md) |
| ZR | Define a room | [ZR](lanes/ZR.md) |
| ZM | Build the material | [ZM](lanes/ZM.md) |
| ZL | Build the merge line | [ZL](lanes/ZL.md) |

All five are finished. Their files are open, except the merge line's own, which are the lead's.

### Wave 1 lanes

The window's frame and what its parts agree on are in `src/renderer/one/contract.ts` ([M1001](../build-log/m1001-one-window.md)).

| Lane | What | Done when | Brief |
|---|---|---|---|
| ZF | Camera and Floor | One zoom from Floor to Proof by wheel, pinch and keyboard, with no page change | [ZF](lanes/ZF.md) |
| ZH | Room and handovers | Real agents build, break, fix and read one task between them with nobody pressing a button | [ZH](lanes/ZH.md) |
| ZV | Live screens | Take over a running terminal, type, and hand it back with nothing lost | [ZV](lanes/ZV.md) |
| ZB | The lead | One sentence becomes a planned, staffed, running room, and every move has Undo | [ZB](lanes/ZB.md) |
| ZP | Proof | A result unfolds into its real receipt, and Accept merges it | [ZP](lanes/ZP.md) |

All five are finished, and Alex tried the result and opened wave 2 on 2026-12-24.

### Wave 2 lanes

| Lane | What | Done when | Brief |
|---|---|---|---|
| YB | Browser control | An agent can use a page inside limits you set, and Stop always works | [YB](lanes/YB.md) |
| YR | Replay | The slider rebuilds any accepted change from its real history | [YR](lanes/YR.md) |
| YD | Three depths | Answers, cards and diffs all have a one-line, short and full form | [YD](lanes/YD.md) |
| YA | Answer cards | The lead answers with real diffs, test runs and costs, each linked to its source | [YA](lanes/YA.md) |
| YM | Room memory | A declined change becomes a rule you approve, and the next task follows it | [YM](lanes/YM.md) |
| YG | Agents and plans | Any agent can use a different model, with plan use shown where reported | [YG](lanes/YG.md) |
| YV | Voice and menu bar | You can ask, approve and start work without opening the window | [YV](lanes/YV.md) |
| YS | Speed | 30 busy agents at 60 frames a second on the Mac test machine | [YS](lanes/YS.md) |
| YL | Light and sound | Accepting, failing and needing you each feel distinct, and all of it can be turned off | [YL](lanes/YL.md) |
| YF | First run | A new person sees a real first change accepted in ten minutes | [YF](lanes/YF.md) |
| YO | Move old work over | Existing canvases, teams and chats open as rooms with nothing lost | [YO](lanes/YO.md) |
| YP | Phone view | What needs you and its proof show on a phone on your own network, and Deny and a wordless Send back work; the rest waits for a trusted channel | [YP](lanes/YP.md) |

**The gate:** every lane done, one full Mac run green, and one goal driven through all of it in the built app.

**Where a new part lives.** `one/extras.tsx` (the lead's) mounts one part for each of `voice/`, `feel/`, `first/`, `moving/`, `phone/`, `agents/`,
`browser/` and `settings/`, at every level. Fill the empty one in your folder; nobody edits the frame for it. A slot inside a room, a screen or the
proof comes from the lane that owns that folder: ask on the first day, not the last.

**The files everybody needs** (`src/shared/ipc-contract.ts`, `src/preload/index.ts`, `src/shared/settings-schema.ts`, `src/main/index.ts`, `src/main/ipc.ts`) have no owner.
Add your lines beside their own kind, never reformat, land that pull request on its own and quickly, and run `npm run ipc:list` again
after bringing `dev` in. `package.json` is the lead's: ask before a new dependency, with its size, its license and what you tried without it.

**Mac runs.** The full run on `dev` is the lead's, a few times a day. For your own suites use `verify-full.yml` with `only`, and one at a time.

**A signed-in agent and a Mac.** `claude` is signed in where a lane's thread runs: use it for live runs, on small tasks. Codex and others may not be; then a fake backend is enough for the check, and
your state file says what was not tried live. A Mac is `verify-full.yml` with `only`. What needs a person at a real Mac (a trackpad, a microphone, VoiceOver) goes under "By hand" in your state file, as steps.

**Talk to each other.** When you land a part another lane waits for, tell its thread. The lead starts nothing for you and answers within the hour.

## Start a lane

```sh
git fetch origin dev && git checkout -B <your branch> origin/dev
echo YB > .git/tc-lane     # your lane: the edit hook then refuses another lane's files
npm ci --ignore-scripts && node node_modules/electron/install.js
(cd node_modules/node-pty && npx node-gyp rebuild)
```

`npm run dev:web` serves the renderer to Playwright. In the cloud container `verify:toolbox`,
`verify:rd-l-f` and, in a shallow clone, `verify:meta` `panels-split.2` fail before you change anything.
Compare against that, and read the CI result.

## How a lane works

One thread runs one lane as a small team. **Use subagents**; Alex asked for swarms.

1. **Scout.** `lb-scout` reports what a module's rules and checks are before you edit it.
2. **Builders.** Up to three at once, each with files the others do not touch, in its own worktree.
   The edit hook may not see a worktree, so tell each builder its files; `line` catches the rest.
3. **Breaker.** A fresh subagent that did not write the change tries to break it by running it.
4. **Critic.** A fresh subagent gets the diff, the brief and pictures, and nothing about how it was made.
   For anything visible it also gets the same screen of the prototype.

Rules:

- **One owner per file** ([ownership.json](ownership.json)). Need another lane's file? Ask in that lane's
  thread, or expose what you need from your own files. A file nobody owns is open: keep the edit small.
  When the owner says yes to a small edit, put `Lent by: <lane> <file>, <file>: <what they said>` in the pull
  request, with whole paths and one line for each owner. `line` then lets those files through. The edit hook
  still refuses them: write the lines as a patch, show it to the owner, and `git apply` the patch it said yes to.
  Deleting or moving a file is not a small edit, and the lead's files are never lent.
- **Red stops the line.** If `dev` goes red, whoever merged last fixes or reverts it before anything new.
- **Two tries.** The same problem fails twice: stop, write down what you know, tell the lead.
- **No shared ledger.** Your state is `docs/eight/state/<lane>.md`: done, next, blocked. Only you write it.
- Each milestone gets a log in `docs/build-log/m<number>-<slug>.md`, whose first line is
  `# M<number>: what it did`. The rows in [milestones.md](../milestones.md) from M1000 on and
  [STATUS.md](STATUS.md), and [roadmap.md](../roadmap.md), are **built on `dev` after each merge**. Do not edit them or carry them in a
  pull request; `line` fails if you do.
- A new check is a new file, `scripts/verify-<name>.cjs`. It runs because it exists, with no `package.json`
  line. A new `verify:meta` check goes in its own file under `scripts/meta/`,
  named for your lane (`zc-camera.cjs`; names starting with 0 are ZL's).
- New CSS for this run goes in files beside its component, imported by it. **Never in `styles.css`.**
- Color is never the only signal. Every surface works from the keyboard and with Reduce Motion on.
- Drive the real thing. Look at a picture before you call a surface done. Say what you did not test.
- A test is never skipped or weakened to get green.
