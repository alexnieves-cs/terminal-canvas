# M1274: the app underneath hears of its agents once a second, and waits while you zoom

Everything the 7.x canvas works out from its chats (who needs you, what links to what, the next task) was worked out five times a
second and drew the whole canvas twice each time, fifteen times a second in all, with nobody able to see it.

- `useShellChatsVersion` (`chat-store.ts`): one notice a second for the readers across chats that draw the canvas, the pages round it
  and the task that runs a team by itself. Uncovered
  it is the same notice as before, at once.
- While the camera moves it waits (`setCoverMoving`, set by `ZoomStage`), at most three seconds more, so four in all: a person who zooms without a
  pause must still be told that an agent asks something.
- A covered panel hears only of what it has to act on: whether its agent works, what it asks, what is put in its box, what it
  refuses. The words come when the cover goes.

Canvas renders in a second, in the cloud container with thirty agents: a room 15 to 4, pan 2, zoom and pinch 1, a flight 4.

**What can go wrong.** A new reader across chats in the 7.x app that uses `useChatsVersion` brings the renders back, silently.
`verify:one-speed-covered` 9 to 12 pin the pace, not who uses it: `bench-one.cjs` prints `canvas renders/s`, which counts `Canvas` alone.
A reader in `CenterPages`, as the team autopilot was, shows only in the renders of `verify:one-speed-cost`.
