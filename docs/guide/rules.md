# Rules for accepting work

Some work does not need you every time. A rule is one sentence you write, such as "Documentation
changes may merge into main when `npm test` passes", and the app then accepts a task that fits it
the way your own press would. You have no rules until you write one, and the app never suggests one.

## Write one

Open **Settings**, then **Rules**, and press **Write a rule**. Fill in the blanks:

- **Changes to**: documentation, or files you name. `docs/` is a folder and everything in it;
  `*.css` is that ending anywhere.
- **may merge into**: one branch.
- **when this passes**: the commands, as you type them into **Run checks**.
- **in the repository at**: one folder on this Mac.

The whole rule is read back to you as a sentence before you save it. That sentence is the rule;
there is no other setting behind it.

## What always comes to you

A rule steps aside, and Decisions says why, when:

- the change touches any file the rule does not cover, including one that was added and then removed;
- an agent is still working on it, or another panel was opened in its folder;
- a comment is open, or something you asked for is not confirmed;
- the check did not run on exactly these files. Only a check started with **Run checks** counts,
  not a command an agent typed;
- the branch has moved on since the task started.

Files that instruct agents or decide what a check does, like `CLAUDE.md`, `package.json` and anything
starting with a dot, are never covered by a wildcard. You have to name them.

A rule merges on this Mac only. It never pushes and never opens a pull request.

## See what a rule did

An accepted task reads "by your rule" on [Decisions](decisions.md), with the rule's words as they
were that day. **Settings**, **Rules** lists the latest ones.

## Stop one

**Pause** stops one rule. **Use my rules** stops them all at once.

## What a rule is not

It is a guard against work that is unfinished, unproven or bigger than you agreed to. It is not
protection from a hostile program: anything running as you can already merge.
