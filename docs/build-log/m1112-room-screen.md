# M1112: the room, with every agent's screen in the middle and what they say beside it

Behind `labs.oneZoom`. `src/renderer/one/room/index.tsx` and the files beside it.

- **Left:** the room's name and goal, when it asks you, the lead's plan (M1131), what it remembers, and Stop everybody.
- **Middle:** the agents' screens, as large as they fit, with who it is, its part and what it is doing now under each.
  An agent with nothing to show stands below them, so no frame is empty.
- **Right:** what needs you, then what the agents said to each other.

There is no board. A column of cards says where work stands and hides who is doing it.

## Rules

- **Every line between the agents is an event in the record**, in the words of whoever said it (`view.ts`). Nothing
  stands in for what the app did not see.
- **A card says who brings it, who tried to break it and who read it**, and only what the record holds.
- **An answer to an agent goes through the one door every surface uses**, and is kept as yours.
- Colour is never the only sign: each agent's part is written beside its name.
- The camera finds things by `data-screen-of` and `data-proof-of`.

See it with made-up work: `npm run dev:web`, then `/one-room/?scene=busy` (`brought`, `asks`, `stuck`, `stopped`, `nine`, `empty`,
with `&theme=dark`).

## Not done

- In a narrow window the plan and the talk share the lower half and scroll.
- Not tried with VoiceOver or on a Mac.

Checks: `verify:one-room-acts`.
