# The finish run (M910–M969): Terminal Canvas 7

Alex, 22 December 2026: *"you have full control to transform this project into what it should've been.
the finished version should be fully complete."*

**The product in one sentence.** Say what you want done, a team of coding agents does it, and you
accept only what is proven.

## What the finished app is

1. **Decisions is home.** One list: what an agent is asking, which check failed, what is ready to
   accept. A finished task shows a one-screen **receipt**: what was asked, what changed, which checks
   passed on this exact change, what it cost, what is still unproven. Two buttons: **Accept** and
   **Send back**. Sessions, Command, Review and Orchestrate stop being tabs; what they do that
   Decisions does not stays one step away in the View menu and the palette.
2. **The canvas is how you look inside.** It is unchanged, and opens from any task.
3. **Turn it over.** One key turns the whole window over. On its back is a mechanical watch movement,
   one small movement per agent, driven only by real state. A stopped agent is a stopped balance you
   can answer from there. It replaces the World as the app's one 3D view.
   Design: the prototype at `/mnt/project-files/2026-12-21-turn-it-over/`.
4. **A goal becomes a team** (M901–M905, already merged here).
5. **The proof travels.** The receipt is a small open file. `tc verify` checks one, and a GitHub Action
   reruns the checks itself and says which results it reran and which were only witnessed.
6. **Rules you write.** "Documentation changes may merge when checks pass." Off until written, every
   use recorded, never widened by the app.

**Out of this run, on purpose:** pulling the engine out of Electron, new agent integrations, new kits,
and anything needing Alex's Apple account or a deploy. Signing stays wired and waiting (M630).

## Branches

Everything lands on **`claude/project-thread-j45b3e`** (the finish branch). A lane's pull request
targets that branch, **never `dev` or `main`**: `dev` flows into `main` at the next release, and Alex
said on 20 December not to merge this work into `main` (on 22 December Alex chose to ship 7.0.0, which
ends that rule). Merge your own pull request once
`npm run check` passes on it.

## Lanes

| Lane | What | Milestones | Wave |
|---|---|---|---|
| DC | Decisions, the receipt, the new navigation (the lead) | M910–M919 | 1 |
| MV | The movement: turn the window over | M920–M929 | 1 |
| PF | The proof file, `tc verify`, the GitHub Action | M930–M939 | 1 |
| SP | Thirty live panels at 60 frames a second | M940–M949 | 1 |
| RU | Rules a person writes | M960–M969 | 2, after DC |
| FD | The front door: demo, site, README, guide; remove the World | M950–M959 | 2, after DC and MV |

```sh
git fetch origin claude/project-thread-j45b3e
git checkout -B <your branch> origin/claude/project-thread-j45b3e
echo MV > .git/tc-lane      # your lane; the edit hook refuses another lane's files
```

Files: [ownership.json](../streams/ownership.json). A file nobody owns is open. CSS goes only between
your `st:<lane>` markers in `styles.css`.

## The contract between lanes

`src/shared/receipt.ts` is the receipt: DC owns it, and the page, the proof file, the rules and the
demo all read it. Need a field? Write it in [requests.md](../streams/requests.md) and message the lead.

## Rules

- State comes from what the app already records. A 3D part, a receipt line or a rule that would show
  something nobody witnessed is not drawn. *Unknown* is a word we show.
- Colour is never the only signal; every 3D view has a keyboard path and a plain list; Reduce Motion
  gets a fade.
- Drive the real thing: Electron runs in the cloud container (`npm ci --ignore-scripts`, then
  `node node_modules/electron/install.js` and `npx node-gyp rebuild` in `node_modules/node-pty`), and
  `npm run dev:web` serves the renderer to Playwright. Look at a picture before calling a surface done.
- Each milestone has a log in `docs/build-log/`, a row in [milestones.md](../milestones.md) and its
  ledger row in [m910-m969-ledger.md](../build-log/m910-m969-ledger.md).
