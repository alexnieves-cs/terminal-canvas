# M1135: a pull request says when a new channel is not counted

A full run on the Mac was red in `verify:ipc`: it expected 238 invoke channels and the contract had 239. Every channel had its
handler. The number was behind by `lead:plan` (M1131), and by the time it was looked at by two more, `agent:take-over` and
`agent:hand-back` (M1122). `verify:ipc` opens Electron, so the check on a pull request leaves it out.

- **The number is 241**, with a line for each of the three, as the file asks.
- **`verify:meta` `ipc-count.1` compares that number with the contract**, without Electron, so the pull request that adds a
  channel is the one that goes red. It was red at 238 and green at 241.
- `scripts/ipc-list.cjs` gives the invoke channels on their own (`invokeChannels`). The list it writes is the same.

**Limits.** That each channel has a handler is still seen only by `verify:ipc`, in a full run.
