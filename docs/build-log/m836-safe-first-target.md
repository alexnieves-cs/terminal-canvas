# M836: a safe first target (FR4)

Lane FR of the user-ready run (`docs/user-ready/PLAN.md`). **Held until after the 15 Dec launch**:
it changes the setup card and adds an IPC channel.

**Before.** The first task had to be pointed at a real repository. A careful person trying the app
for the first time had nowhere safe to let an agent change code.

**Now.** The setup card's First task step says "Or practise first: a small repository with one
failing test, made in a temporary folder, so nothing real is touched." with **Use a practice
repository**. Only that press makes anything: main creates a NEW temp folder (`mkdtemp`, never a
reused one) holding a README that says it is practice, `slugify.sh` with one bug (it does not
lowercase) and `test.sh`, which fails with its own words. With git it is one commit, so the review
shows exactly what the agent changed (the author is set on the command line, because a fresh Mac
has no git identity). Then setup closes into the new-task sheet, filled in with the practice task,
its brief, the check `sh test.sh passes` and the practice folder. **Nothing starts**: the person
sends it from the sheet like any task.

Plain `sh`, because every Mac has it and not every Mac has node or python. git comes from the login
PATH main already resolved, never `/usr/bin/git`, which on a Mac without the Command Line Tools
opens an install dialog. Without git the folder is still made and the task still works.

**Where things live.** `src/main/practice-repo.ts` (the folder and its files), `src/shared/practice.ts`
(the words and the result type), `practice:prepare` (one new invoke, `verify:ipc` 224 channels), the
First task step in `Onboarding.tsx`, and `completeOnboarding(answers, start)` in `useShellTail`.

**Checks** (`verify:onboarding`, plain tier), watched failing first (54/57, the missing modules):
- `practice.1` against a real temp folder: a new folder each call, the README, the test failing
  with its words, passing once the script is fixed, one commit with git, the folder without git, a
  folder that cannot be made refused in words;
- `practice.2` the First task step's offer and the task it hands over;
- `practice.3` the folder made only on the press, through `practice:prepare`, and the sheet filled
  in, never started.

**Merge note.** `verify:ipc`'s channel count goes 223 to 224 here, and the crash-report stack (#197)
takes it 223 to 224 too. Whichever merges second sets it to 225.

**Not done here.** A refusal (a temp folder that cannot be written) is logged and the card stays
open; it says nothing on screen yet. The practice offer is only on the setup card; a palette row
for it would let a person come back to it later.
