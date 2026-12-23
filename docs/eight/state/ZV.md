# ZV state

Lane ZV, live screens. Only this lane writes here.

**Done**
- M1120: lend a running terminal, take it over, hand it back.
- M1121: the live screens and the full one with its controls.
- M1122: taking over a chat agent, and telling it and the room what you changed.
- M1123: thirty screens measured on the Mac; a terminal started out of sight gets its panel's grid.

**Next**

**Blocked**
- Nothing.

## How to use it (for the other lanes)

- `<AgentScreen engine panelId live />` fills its box. Give the box an aspect ratio; it draws its own ring and
  corners. `live={false}` is drawn every three seconds instead of four times a second.
- `useHands(panelId)` and `handsOn(panelId)` from `one/screen/hands`: has the person taken it over?
- `tellAgent(engine, panelId, text)` from `one/screen/tell`: `'sent'`, `'waiting'`, or `{ refused }`.
- Never `handle.write` to reach a terminal's program: it only draws. `registry.tell` types and presses Enter.
  What the person pastes goes through `registry.pasteByHand`.
