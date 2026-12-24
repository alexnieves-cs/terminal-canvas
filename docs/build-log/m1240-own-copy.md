# M1240: an agent works in its own copy without asking: it reads, runs the task's checks and edits there, and what you refuse is told to the next one

*Ask me* asked about every `git status`, every `npm test` and every file an agent wrote in its own worktree: four to
six questions for a small task. It now means what its name says: you decide what is accepted, and what leaves that copy.

## What goes through, under all three rules

| Kind | What it is |
|---|---|
| Reading | The tools that only look, and a short list of shell programs with the options that write or start something taken out |
| Checks | A command that is exactly one the task names, alone or piped into something that only reads |
| Its own copy | Writing and editing files (by tool, or written out with `cat`), `mkdir -p`, `git add` and `git commit` with a message |

Everything else is asked, as before. High risk is still asked every time, and so is anything outside the folder.

## Decisions worth knowing

- **The list says what is harmless, never what is harmful** (`src/shared/rooms/own-work.ts`). A command line is read
  strictly: plain words, quotes, `&&`, `||`, `;`, `|` and a line end. A variable, a substitution, a brace or a redirect
  to a file makes the whole line a question. A program or option nobody wrote down is a question too.
- **Some files are asked about even in its own copy**: what starts with a dot (`.git`, hooks, an agent's own settings,
  continuous checks), `package.json`, makefiles and `node_modules`, which say what a check or a commit runs, and
  `CLAUDE.md` and `AGENTS.md`, which the breaker and the reader are told before they begin.
- **A link is looked for on the disk**, because its name does not show where it leads. `hands.ts` lists each folder on the
  way before it says yes, names with a dot included (`files.list` has a second argument for that). Only under *Ask me*: the
  other two rules said yes to the same request before this, and still do.
- **A shell that has moved is not trusted.** An agent's shell stays where it last went, so after a `cd` elsewhere only a
  command that first goes back to its own copy goes through. A check that changes folder goes through alone.
- **`diff` is asked about.** Given two folders it opens whatever has the same name in both, through links. `git diff` is not.
- **It is not a sandbox.** An agent that may write a test and run it can do what a test can do. The app has always run
  the same check itself once the work is built, so this opens nothing new, but do not read more into it.
- **Its copy is the folder of the work in its hands**, and only while the room would answer for it. With no work, in your
  hands, in a room that is stopped or not looked over, or in another folder, nothing answers for it, so whatever it asks
  waits for you and is counted, under every rule.
- **It knows Claude's tools by name.** An agent of another maker names its tools in its own way, so what it raises under
  *Ask me* is asked as before.
- **Text may be written out in the command**, because that is how agents write files and commit messages: `cat > a <<'EOF'`
  and `git commit -F - <<'EOF'`, only with the quotes that keep the shell from reading the text.
- **A no is remembered by the conversation it was said in.** The next builder, fixer or breaker in that folder is told
  what was refused, until the same thing gets a yes. Whoever reads the change cold is not: those are the builder's words. Nothing new is stored. Claude and Codex say when an answer was a no. The agents that
  speak ACP (Gemini, Copilot and others) only say that a tool failed, so there a no is not passed on.

## Found on the way

A room nobody has looked over said it "came from somewhere else". One that starts from a ready-made plan did not, so the
reason now is only that nobody has looked it over.

An agent whose question you answered after half an hour was called stuck a moment later, because it had written nothing
since it asked. The half hour now counts from when it last waited.

`verify:one-room-own` is the check. The long list in it is of what must be asked.
