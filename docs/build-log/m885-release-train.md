# M885 (IN5): the release train

6.4.1 moved `main` through a pull request built by hand (#208), because a Claude session can't
create a branch or call the merges endpoint through its proxy. A workflow's own token can make
the branch, so that step is now `release-train.yml`.

- **Dispatch only**, with one input, a dev sha (empty means dev's head). The sha is checked as a
  full sha before anything uses it, and checked to be on `dev`.
- **The gate** (`scripts/release-train.cjs`): a green `verify-full.yml` run AND a green soak, both
  on exactly that sha. A soak's pull-request trigger is a ten-minute smoke of its own files and
  doesn't count. A sha without both is refused, and the error names which run is missing.
- **The notes**: `package.json` at the sha names the version. `docs/release-notes/<version>.md`
  must exist, and it becomes the pull request's body, with an upgrade note (Homebrew, the DMG,
  what is kept, the launch check) and the candidate and both run links below it. A version that
  is already tagged is refused.
- **The branch and the pull request**: `release/<version>` at the sha (reused if it's already
  there at the same sha, refused if it's at another), then `release: <version>` into `main`. If
  the repository setting "Allow GitHub Actions to create and approve pull requests" is off, the
  run stays green, warns, and puts the one-click compare link and the body in its summary.

The steps a person follows are in `docs/releasing.md`, linked from CONTRIBUTING.

## Checks

- `verify:release-train` (new suite): `train.gate.1` covers which runs let a sha through.
  `train.body.1` covers what the pull request says.
- `verify:meta train.1` pins the workflow's shape: dispatch only, the sha checks, the script call,
  and the permissions.

## Owed

The first real dispatch, which will be 6.5.0. That run is the first time we'll know whether
Actions may open pull requests in this repository.
