# M1251: the app asks each agent program for its models and your plan's use, and can say who should run on what

Two things the lead and an agent's profile need, with no screen yet: what each agent program says about itself, and a judgment
that goes only by that.

## What each program says

`main/plan-use.ts` starts the program, asks, and stops it. No model is run, so it costs nothing. `window.canvas.env.engines()`
returns one row for each backend.

| | Claude Code 2.1.357 | Codex 0.180.0 (both its rows) | The others |
|---|---|---|---|
| Asked through | control requests on `stream-json` | `app-server` | nothing the app can ask |
| Models | `initialize` | `model/list` | "has no list the app can ask for" |
| Signed in | does not say it plainly; the environment report's guess is used, as a guess | `account/read` | the same guess, where there is one |
| Plan use | `get_usage`, and what a running conversation is told (the newer wins) | `account/rateLimits/read` | "does not say how much of a plan is used" |

- **Nothing is estimated.** Plan use is a figure with the time it is from, or a sentence saying there is none. An absent figure is
  never zero.
- **A no is not a figure.** When the service refuses, the app says it takes no more, and until when if it was told. A warning near the
  end (`allowed_warning`) is not a no. It used to count as one, in the overnight pause too.
- What a conversation is told in passing names only some windows. The others stay, with the time they are from.
- **Who is signed in stays in main.** The answers can hold an email address and an account id. Only yes or no comes out.
- A program that does not end when it is asked to is made to.
- An answer is kept for three minutes and shared by everybody who looks. An empty one is not kept.
- `planRoom` says open, near (85 percent) or out. A window that has already opened again counts as nothing, and one that is
  only for another model does not slow this one.

## The judgment

`shared/agent-choice.ts`, for the lead (YA) and the runner (YM) to call.

- `engineProblem`: not installed, not signed in or switched off, with what to do and the line to paste. When it is only a guess
  it says so (`maybe`).
- `staff`: which agents of a new room should run on something else, each with its reason in one line. An agent somebody has
  chosen for is left alone. With a second maker ready, one of three runs on it, so what one maker builds another tries to break.
  A lighter model goes to small work only.
- `rankFor`: who to ask first for a piece of work. Another maker than the builder's comes first for breaking and reading.
- **No model is named in the code.** The lighter one is the one its maker calls right for simpler tasks. A maker that says no
  such thing gets no lighter model.

## Mended on the way

A message to Codex that began with a dash was read as an option and refused. The words now come after `--`, on the first turn and on
every later one. Tried against codex 0.180.0: the message arrives word for word. A message that is only a dash gets a space after it, because Codex reads a bare one as "look at
stdin".

## Checks

`scripts/verify-one-agents-use.cjs`. The stand-ins answer line for line what the real programs did (`scripts/fixtures/one-agents/`).
The reader was also run against both real programs in this container: 0.4 seconds for the two.

**Not seen for real:** a plan with limits. Neither program here reported any. Those answers are written from the makers'
own types (the Agent SDK's, and what `codex app-server generate-ts` writes). The first person with a plan should look at it.
