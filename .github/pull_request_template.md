<!-- For a lane of the live run (docs/eight/RUN.md) only. Everyone else: skip this block.
     Put these three lines above "What this changes", outside this comment. The check named "line" reads them.
     <who> is a name for the reviewer, two different ones. <commit> is the last commit they looked at.

Lane: ZX
Broke it: <who> @ <commit>: <what they tried and what they found>
Read it: <who> @ <commit>: <what they found>
-->

**What this changes, and why**

**How it was checked**

- [ ] `npm run check` is green (CI runs it for this pull request)
- [ ] New behaviour has a check, and that check was watched failing first
- [ ] Docs updated if a user sees the change (`README.md`, `docs/guide/`) or an invariant moved (`docs/load-bearing.md`)
- [ ] A change that moves pixels says which screens, with a screenshot
