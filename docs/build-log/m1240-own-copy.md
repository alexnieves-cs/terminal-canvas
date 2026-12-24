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
  continuous checks), `package.json`, makefiles and `node_modules`. They say what a check or a commit runs.
- **A link is looked for on the disk**, because its name does not show where it leads. `hands.ts` lists each folder on the
  way before it says yes. What the listing does not show is asked about.
- **It is not a sandbox.** An agent that may write a test and run it can do what a test can do. The app has always run
  the same check itself once the work is built, so this opens nothing new, but do not read more into it.
- **Its copy is the one its work is in.** An agent with no work in its hands has none, and is asked about everything.
- **A no is remembered by the conversation it was said in.** Every order to a later agent in that folder quotes what was
  refused and says to do without it. Nothing new is stored.

## Found on the way

An agent whose question you answered after half an hour was called stuck a moment later, because it had written nothing
since it asked. The half hour now counts from when it last waited.

`verify:one-room-own` is the check. The long list in it is of what must be asked.
