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

## The GitHub Action

A record made on the author's machine can be faked, so the Action does not ask the file whether the
checks passed. It runs them again, and marks each result:

- **Reran**: a check from the base branch's list, run on this pull request's exact commit.
- **Only witnessed**: the proof file says so, and nothing here checked it. It never earns a pass.

It passes when every check on the list was reran, passed, and still means what the base branch says it
means. The file can only make the answer worse: a failed check it records stops a pass, a pass it
records changes nothing.

### Set it up

**1. Commit the list of checks to your base branch**, as `.github/proof-checks.json`:

```json
{
  "v": 1,
  "setup": ["npm ci"],
  "checks": [{ "run": "npm test", "minutes": 20 }],
  "definedBy": [".npmrc", "package.json#scripts.pretest", "package.json#scripts.test", "scripts/run-tests.js"]
}
```

`definedBy` names what decides what a check *means*. `npm test` is only as good as the script behind it,
and a pull request can change that script to `true`. When one of these differs from the base branch, the
check still runs, but the change does not pass until a person has read it. `file.json#a.b` watches one
value, so an ordinary edit to `package.json` is not a problem.

**2. Add the workflow:**

```yaml
name: proof
on: pull_request
permissions:
  contents: read
jobs:
  proof:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.event.pull_request.head.sha }}
          fetch-depth: 0
          persist-credentials: false
      - uses: alexnieves-cs/terminal-canvas/.github/actions/verify-proof@<full commit sha>
```

Add `with: { require-proof: 'true' }` to fail a change that brings no current proof file. The outputs are
`result` (`pass` or `fail`) and `file`, a proof file holding what this run reran; upload it to keep it.

It is not on the Marketplace. In this repository it runs from
[proof.yml](../.github/workflows/proof.yml), when a change brings a proof file, and it is not required.

### What it defends against

| Someone tries to | What happens |
|---|---|
| Commit a file that claims every check passed | The checks run here. The claim is shown beside the real result. |
| Mark the claim `reran` | Ignored. Only a check this run started is called reran. |
| Put their own commands in the proof file, or in `.github/proof-checks.json` | Nothing from the pull request's copy runs. The list is read from the base commit. |
| Change what `npm test` does | `definedBy` differs from the base branch, so it does not pass. |
| Reuse a proof from another change | The tree does not match. It is called stale and nothing in it is used. |
| Hide code in `.proof/` | Only the proof file itself is left out of its own hash. |
| Point `.proof/x.json` at another file with a link | Refused. Files are read out of git, never through a path. |
| Have one step rewrite the files the next one checks | The files are compared with the commit before every check. |
| Write `result=pass` into the runner's files | They are overwritten after the last check. |
| Start a runner command, or put a link or a mention in the summary | Log commands are off while a check runs, and the file's text is escaped. |

### What it cannot do

- **A check runs the pull request's own code.** Code written to make its own test pass will. So will a
  test the change deleted or weakened. Those are in the diff, and reading the diff is still a person's job.
- **A pull request can edit the workflow file** that calls the Action, or remove it. Require review for
  `.github/` (a CODEOWNERS rule), or use an organization ruleset that takes the workflow from your
  own branch.
- **It refuses `pull_request_target` and `workflow_run`.** Both run beside the repository's secrets, and
  this runs a stranger's code. Give the job no secrets and `contents: read`. The variables a check
  sees are cut to a short list, but code on the same machine can find more than its variables.
- **Never call it as `./.github/actions/verify-proof` from the pull request's own checkout**: the change
  would bring its own judge. Pin a commit, or check the base branch out beside it as `proof.yml` does.
- **The list is as trustworthy as the people who can push to the base branch.**

Code: [`src/shared/proof.ts`](../src/shared/proof.ts), [`src/cli/proof-policy.ts`](../src/cli/proof-policy.ts)
and [`src/cli/proof-action.ts`](../src/cli/proof-action.ts); after changing them, run
`node scripts/build-proof-action.cjs`. Checks: `npm run verify:proof`.
