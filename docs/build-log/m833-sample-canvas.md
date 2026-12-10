# M833: nothing installed still works (FR3)

Lane FR of the user-ready run (`docs/user-ready/PLAN.md`). **Held until after the 15 Dec launch**:
it changes the setup card and adds a canvas strip.

**Before.** A Mac with no agent CLI reached the setup card's agents step with three "not installed"
rows and a plain shell. The only ways on were Skip setup or Continue to an empty canvas, and the
starter canvas refuses with no engine discovered. Nothing showed what the app is for.

**Now.** When every agent row answered "not installed" (never beside a found agent, never while
discovery has not answered), the agents step offers **Open a sample canvas**. It closes setup and
lays out three terminal panels around the view's centre through the canvas's one spawn door:

- `Sample · agent fixing a test`: a scripted agent reading, editing, running the tests and asking
  for a review.
- `Sample · agent that needs you`: a scripted agent that stops on a question and answers anything
  typed with one fixed sentence (install an agent CLI to talk to a real one).
- `Sample · a real shell`: a login shell, which works with nothing installed.

A scripted agent is `/bin/sh -c` printing fixed lines with one-second pauses, then a `read` loop.
It reads nothing, writes nothing and reaches no network. Its lines hold no single quote (checked),
so single-quoting each is the whole escape.

**Labelled as a sample.** Every title begins `Sample · `, each scripted agent's first line says it
is scripted, and while any sample panel is open the canvas wears a strip, "Sample canvas: two
scripted agents and a real shell. Clear sample closes all three.", with **Clear sample**, which
closes every sample
panel in one click and nothing else. The title prefix is the mark (`src/shared/sample-canvas.ts`):
no new record in the layout file, and a sample panel the person renamed has become theirs.

**Checks** (`verify:onboarding`, plain tier), all watched failing first:
- `sample.1` every panel is titled as a sample, the scripted lines say so first and cannot break
  their quotes;
- `sample.2` each scripted agent, run under `/bin/sh` with a typed line, prints exactly its lines
  and the reply, and its script is nothing but `printf`, `sleep 1` and the `read` loop;
- `sample.3` the card offers it only when every row is "not installed";
- `sample.4` the wiring: setup closes, each panel goes through `onSpawn`, the strip shows while a
  sample panel is open, and Clear closes exactly the sample panels.

**Not done here.** Real chat panels with scripted replies (the web demo's studio has them) would
show the inspector, cost and review; they need a backend that is not a CLI, which is a larger
change than this item. A real-app walk from "no agent CLI" to the sample canvas is owed to the
nightly suite once the freeze lifts.
