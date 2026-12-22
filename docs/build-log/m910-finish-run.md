# M910 — the finish run, and the receipt every lane reads

Alex handed over the whole product on 22 December 2026. This milestone joins the two pieces from the
day before (accepting work as the centre; the window that turns over) into one plan,
[finish/RUN.md](../finish/RUN.md), merges the unmerged goal-to-team work (M901–M905) and fixes the one
contract the lanes share.

`src/shared/receipt.ts` is a pure projection. It judges nothing itself: the verdict is
`verificationOf`'s (M307) and each check's outcome is `bindCheckFreshness`'s (M286), so the receipt
cannot call a change proven that the review calls unverified. What it adds is the one-screen shape and
two words the app did not have: what is **unproven**, always listed, and whether a result was
**witnessed** by this app or **reran** by somebody else.

A cost nobody measured is absent, never zero.

Checks: `verify:receipt`.
