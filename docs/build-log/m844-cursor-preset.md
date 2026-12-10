# M844: the Cursor Agent preset runs the support table's binary (lane AG)

Lane AG of the user-ready run. Held with the other app changes for the launch freeze.

**What the brief said:** the built-in Cursor preset runs the wrong binary name, and
`src/shared/agent-support.ts` has the right one.

**What was found:** on `dev` they already agree. `src/main/presets.ts` and the support row both run
`cursor-agent`, the env report probes `cursor-agent`, and `npm run agents:table` is in step
(`agent-support.1` green). The ledger's note is about something else: Cursor's newer docs name the
command `agent`.

**Why the preset stays on `cursor-agent`:** Cursor's current installer puts BOTH names in
`~/.local/bin` (`agent`, and `cursor-agent` kept as a link to the same program), and the older
installer made only `cursor-agent`. So `cursor-agent` starts Cursor on every install there has been,
and `agent` only on the newer ones. `agent` is also a generic name that another tool on the PATH can
own, and the preset menu enables a built-in when its command is found, so the preset would turn on
for a binary that is not Cursor. The guide page (`docs/guide/agent-cursor.md`, M810) already says
this and what to do if a later installer drops the old name. cursor.com was not reachable from the
cloud session to read the page again; a web search of Cursor's install page and its install script
confirmed both names are still made.

**What changed:** the check that was missing. `agent-support.2` only asked that a row's command
appear in SOME preset, so the Cursor Agent preset could have run any binary while another preset
carried the name. `verify:meta agent-support.3` pins it per id: the built-in preset named for each
row runs exactly that row's command. Watched red by pointing the preset at `agent`
(`cursor-agent: runs agent, the row says cursor-agent`), then green with the file restored.

If Cursor stops shipping `cursor-agent`, the fix is one row in `agent-support.ts` and the preset
beside it, and this check says when the two disagree.

The brief asked for a rename of the preset's binary. That was wrong: the preset and the support table already agreed, so this milestone pins them instead of renaming anything.
