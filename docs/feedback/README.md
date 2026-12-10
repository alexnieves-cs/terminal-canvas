# Feedback digests

One file per ISO week, written every Monday by `.github/workflows/feedback-digest.yml` (M877) from
the issues people opened through the forms: the feedback form, bug reports and feature requests.
The maintainer's own issues and bots' are left out. Each file has the week's counts, its themes,
what shipped in answer, and a **You asked** list that release notes pull from:

```sh
node .github/scripts/feedback-digest.cjs --you-asked 2026-12-10   # lines from weeks ending after that date
```

A week with nothing in it says so. The digest is a pull request into `dev`, so it's read before
it lands.
