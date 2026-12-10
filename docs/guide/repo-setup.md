# A repository's own setup

Before an agent starts in a new lane, Terminal Canvas can prepare that lane by installing
dependencies and starting services. When the agent says it is done, the app runs your checks to
see whether it is. Those commands are the repository's setup. You can keep the setup in the
repository itself, so everyone who clones it is offered the same one instead of typing it again.

The app never runs a setup that arrives in a clone. Whoever committed the file chose the commands
in it, so nothing in it runs until you have read it and saved it yourself.

## Write it once: `tc init`

From any folder inside the repository, run:

```sh
"$HOME/Library/Application Support/Terminal Canvas/bin/tc" init
```

`tc` is installed there the first time the app starts. The app does not need to be running for
`tc init`.

It writes `.terminal-canvas/setup.json` at the repository's root, holding what it found in the
repository's own files: the install commands, services with their ports, and the checks. It
runs none of them. Open the file, fix anything it guessed wrong, and commit it.

`tc init` will not overwrite a file that is already there. Use `tc init --force` to write it again.

## Opening a repository that carries one

When you start a task in a repository that has the file, and you have not saved a setup for it,
the **Setup** line in New task reads *the repository carries a setup (…), not in use until you
read and save it*. Its button is **Read the repository’s setup…**. **Repository setup…** in the
palette (`⌘K`) opens the same sheet.

The sheet shows every command from the file, names the file, and says nothing in it has run.
Read each command. Change anything you would not run yourself, then choose Save. From then on,
every new lane of this repository is prepared with what you saved. If you close the sheet
without saving, nothing is used.

Your saved setup wins over the file. If a teammate changes the file later, the app keeps using
what you saved. To pick up their change, read the file and update your setup in **Repository setup…**.

## Presets travel the same way

Use **Export a pack…** in the palette to export saved commands and workflows to a file. Save it
in the repository as `.terminal-canvas/pack.json`. The setup sheet then shows **Read the
repository’s presets…**, which opens the pack preview: it lists what the pack holds and adds
nothing until you choose Add. Each preset is added unreviewed, so you read it before it runs,
like any pack you import.

## When the file is not offered

The app skips the file, and the sheet says why, when:

- it is not valid JSON, or it was written for a newer version of the app;
- it is larger than 64 KB;
- the file, or the `.terminal-canvas` folder, is a symbolic link (`tc init` also refuses to write
  through one).

A single command that holds an invisible or control character is dropped, from a saved setup
too. Such a command could look like `npm test` on screen and run something else.

See [Privacy and security](privacy.md) for what else an agent can reach, and
[Recipes](recipes.md) for jobs that use a saved setup.
