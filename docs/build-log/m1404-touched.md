# M1404: what counts as touching a terminal that was shown from outside

- A terminal of yours that something else opened keeps its hands off the keyboard until you touch it (M1403). A press by an
  assistive tool has no pointer and no key, so it did not count: Start it again started the shell and left the keyboard
  nowhere. A click counts now.
- A pinch that springs back arrives at the same screen again. It no longer sets the terminal back to untouched.
- `verify-one-yours` waits for its shells before it closes. Once, all its checks passed and the program then aborted.

Checks: `verify:one-yours` `yours.outside.2`, `verify:one-screen-view` `view.full.3`.
