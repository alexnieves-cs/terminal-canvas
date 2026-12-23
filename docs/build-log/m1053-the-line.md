# M1053: a pull request says whose it is, who broke it and who read it

A new check, `line`, reads the description of a pull request into `dev`:

```
Lane: ZL
Broke it: <who> @ <commit>: <what they tried and what they found>
Read it: <who> @ <commit>: <what they found>
```

**Files.** What the pull request would change on `dev` if it merged now is compared with `docs/eight/ownership.json` as it is on `dev`. The edit hook
sees only the edit tools; this also sees a file changed from the shell. The files built on `dev` (M1052) are
refused too, because carrying one makes the next pull request conflict.

**The record.** Needed when source changed; words and pictures under `docs/` need none, code there does. Two different reviewers, each on a
commit after which no source changed. Merging `dev` in does not count as a change, unless a source file
conflicted and was settled by hand. After a second round, add a second line. A rebase or an amend loses the commit, so the change
must be looked at again.

**Who it is for.** A `claude/` branch in this repository. Work outside the run writes `Lane: none`, and still
may not touch a live lane's file. A branch with another name and no `Lane:` line is taken for a person's. Dependabot, forks and people pass without a lane. So do pull requests into
`main`.

**What it does not prove.** It checks that a record is there and current. It cannot tell a true record from a
false one. The check is not required by GitHub, so a lane that merges on red is stopped by nothing but the rule.

It runs `dev`'s copy of the checker, so editing the checker does not change its own verdict. GitHub does run
the pull request's copy of the workflow file, so a change to `line.yml` needs a reader's eye. Ask before CI does with
`npm run eight -- pr <number>`.
