# M846: a recommended preset per agent (AG6)

Lane AG of the user-ready run. It changes what the app shows, so it is held for the launch freeze
in draft #203. #196 also edits presets and the setup card, so this diff stays narrow. presets.ts
gains one import and one spread line, and #203 rebases last.

**The check came first.** `verify:recommended-presets` (plain tier) was written before the code
and watched red at 0/4, then went green.

## What it does

- **One per CLI.** Every CLI in `agent-support.ts` has exactly one built-in preset marked
  recommended. Each one runs that CLI from `~` in a fresh worktree, so its edits land on their own
  branch and your checkout stays as it was. Claude keeps its existing `claude-worktree`. The other
  seven get a `<id>-worktree` built-in in `src/shared/recommended-presets.ts`, which presets.ts
  appends after the built-ins a person already knows.
- **Marked in the sheet.** The spawn sheet's list reads "Codex in a fresh worktree
  (recommended)", or "(not on PATH)" when the CLI is missing. When that preset is chosen, the
  sheet says, under the choice, "Recommended: its own worktree, so your checkout stays as it
  was." followed by the approval words.
- **The approval mode in plain words.** These are each CLI's own default as its vendor documents
  it, checked on 10 December 2026:
  - Claude Code: asks before each edit and command, and the request shows on the canvas.
  - Codex: workspace-write with on-request approvals, so it edits and runs commands inside the
    folder and asks before going outside it or to the network
    (developers.openai.com/codex/agent-approvals-security).
  - Copilot CLI: reads on its own and asks before each edit, command or web request
    (docs.github.com, "Allowing tools").
  - Gemini CLI: the `default` approval mode asks before each edit and command
    (geminicli.com/docs/reference/configuration).
  - OpenCode: most permissions default to allow, and leaving the folder asks
    (opencode.ai/docs/permissions). The words say so plainly, and the worktree is what keeps its
    edits off your checkout.
  - Cursor Agent: asks before it runs a command. This one comes from secondhand sources. The
    official CLI permissions page was not reached.
  - Amp: with no matching rule, the main thread asks, and built-in rules allow a few safe commands
    such as `ls` (ampcode.com/permissions).
  - Kimi Code: Always Ask is the default, so reads run and every edit or command asks
    (kimi.com/code/docs, Interaction and input).

  The app passes no approval flag. A flag spelled for one version of a CLI makes a spawn fail on
  the next, and the default is what each agent's setup page in the guide tells a person to expect.
- **The guide:** the Supported agents page says what the mark means.

## Checks

- `one.1`: every supported CLI has exactly one recommended built-in, which runs it, from `~`, in a
  worktree.
- `words.1`: each recommendation is a sentence about asking, with no flag, mode id or dash in it.
- `sheet.1`: the list label and the sheet's sentence.
- `narrow.1`: the shell stays first, ids stay unique, and presets.ts takes the rows in one place.

`verify:borrow` (built-ins stay ahead, unique ids) and `verify:meta agent-support.3` (each support
row's id preset runs its command) stay green.

Follow-up: Cursor's words should be re-checked against its official CLI permissions page.
