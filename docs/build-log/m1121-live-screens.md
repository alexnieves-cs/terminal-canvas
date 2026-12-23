# M1121: an agent's live screen at every size, with the controls under the full one

Lane ZV, `src/renderer/one/screen/`.

**What it does**

- `AgentScreen` shows a terminal's own output, or what a chat agent did: what it said, the command it ran with its
  answer, the change it made as a diff, and what it is asking. The ring is its state, from `panel-state.ts`.
- A small terminal is a PICTURE. xterm keeps the parsed grid whether or not it is on screen, so the picture is a
  read of that grid painted on a 2D canvas: no second terminal, no WebGL context, no resize. Letters are 11 to 14
  pixels, and a line too long for that is cut at its end.
- In the picture only, a colour a program chose is moved until it reads at 4.5:1 on what is behind it. Text the
  program asked to be dim is still drawn dimmer than that.
- A screen draws at most four times a second, a still one (`live: false`) at most every three seconds, so it is
  never older than that and carries no age. One nobody can see (scrolled away, behind, a hidden window) stops
  listening, to its output, its conversation and the registry. Output draws a screen; time alone does not.
- `ScreenPart` is the full one. While the camera is at rest it lends the real terminal; in flight it is the
  picture. Under it: who, what it is doing, *Next*, *Take over* and *Hand back* (⌘Esc). Escape alone belongs to the
  program while the keyboard is in it.
- `hands.ts` says who has the controls (`useHands`, `handsOn`). Turning the window off hands everything back, except a
  terminal with half-typed words and messages waiting: that one goes back when the words are sent.
- `tell.ts` says something to an agent without taking it over: `sent`, `waiting`, or why not. It refuses while a
  terminal agent is asking something, and while words nobody sent are on its line.

**Not here yet:** taking over a chat agent (M1122).

Checks: `scripts/verify-one-screen.cjs` and `scripts/verify-one-screen-view.cjs` (a real window, and thirty at once).
