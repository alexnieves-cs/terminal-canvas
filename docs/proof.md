# Proof files

A proof file says what was asked, what changed, which checks passed and what is still missing, for
**one exact version of your files**. It is the app's receipt, written so it can leave the app: a small
JSON file that sits in the repository as `.proof/<name>.json` and travels with the change.

**It is a record, not a signature.** An agent's own machine wrote it, so anyone with that machine could
have written anything. Nothing in this repository treats the file as proof on its own.

## Make one

- **In the app**, a task's receipt goes along when you open a pull request, in the same commit. If the
  lane changed after the receipt was made, nothing is pushed and you are asked to look again.
- **In a terminal**, with no app running:

  ```sh
  tc proof --title "Export to CSV" -- npm test
  git add -A && git commit
  ```

  It runs the command, writes the exit code down, and exits as the command did.

## Read one

```sh
tc verify .proof/export-to-csv.json                 # against the files in this folder
tc verify .proof/export-to-csv.json --commit HEAD   # against a commit
```

It runs nothing. It compares the file with what is here and lists what holds, what failed, what is
stale and what is unproven.

| Exit | Means |
|---|---|
| 0 | **Holds.** It is about exactly these files, every check it records passed, and it lists nothing as missing. |
| 1 | **Failed.** It is about these files and records a check that failed. |
| 2 | **No answer.** Not a proof file, no repository here, or a bad argument. |
| 3 | **Stale.** It is about other content. One edited line is enough. |
| 4 | **Unproven.** Nothing failed, but something is missing: no person has reviewed it, a criterion is not confirmed, or no check ran on this version. |

`--json` prints the same answer for a script.

## The format

An [in-toto Statement v1](https://github.com/in-toto/attestation/blob/main/spec/v1/statement.md),
unsigned:

```json
{
  "_type": "https://in-toto.io/Statement/v1",
  "subject": [{ "name": "git tree", "digest": { "gitTree": "45b0ad24a72e…" } }],
  "predicateType": "https://github.com/alexnieves-cs/terminal-canvas/proof/v1",
  "predicate": {
    "writtenBy": "Terminal Canvas",
    "writtenAt": "2026-12-22T01:00:00.000Z",
    "title": "Export to CSV",
    "asked": { "brief": "Export the table", "criteria": [{ "text": "quotes work", "met": true }] },
    "changed": { "files": 2, "added": 9, "removed": 1 },
    "checks": [{ "command": "npm test", "outcome": "passed", "how": "witnessed", "exitCode": 0,
                 "at": "2026-12-22T00:59:00.000Z", "onThisChange": true }],
    "agents": [{ "name": "Ada", "tool": "Codex", "costUsd": 0.5 }],
    "costUsd": 0.5,
    "proven": ["reviewed at this revision"],
    "unproven": [],
    "verdict": "proven",
    "redacted": 0
  }
}
```

- **The subject is a git tree**, the hash git itself gives a folder's content. It covers every file a
  commit would hold, new files included. It does not cover ignored files, such as `.env` or
  `node_modules`, though a check may have read them.
- **The file leaves itself out**, because it cannot contain a hash of itself. Only that one file is left
  out: anything else in `.proof/` is content like any other. To work the tree out by hand for a commit:

  ```sh
  export GIT_INDEX_FILE=$(mktemp -u)
  git read-tree HEAD && git rm -q --cached .proof/export-to-csv.json && git write-tree
  ```

- **`how`** is `witnessed` (the writer ran it) or `reran` (someone ran it again). Inside a file, both are
  the file's word.
- **`onThisChange`** is false when a check tested an earlier version.
- **`verdict`** is for a person reading the file. No program here reads it back.
- **An amount nobody measured is absent**, never zero.
- A reader ignores fields it does not know, and refuses the whole file when one it knows is malformed.

## What it gives away

The file holds the task's title and brief, its criteria, the check commands, and the agents' names, tools
and cost. Anyone who can read the repository can read it. Tokens and keys are taken out first, by the
same gate as every other export, and `redacted` says how many. That gate knows the shapes of common
tokens; it cannot know that a sentence is private.

Code: [`src/shared/proof.ts`](../src/shared/proof.ts). Checks: `npm run verify:proof`.
