<!-- Built by scripts/eight/tables.cjs from docs/eight/state/*.md. Do not edit: change your lane's state file. -->
# Where each lane is

From the state files merged into `dev`. For open pull requests too, run `npm run eight`.

| Lane | What | Done | Next | Blocked |
|---|---|---|---|---|
| [ZF](state/ZF.md) | Camera and Floor | 1 | The Floor's contents: every room, who is in it, what each is doing, what waits |  |
| [ZH](state/ZH.md) | Room and handovers | 1 | M1111: leave alone an agent a person has taken over; follow a lane that falls behind; stop everything at once; change who does what |  |
| [ZV](state/ZV.md) | Live screens | 2 | M1122: taking over a chat agent, and telling it and the room what you changed |  |
| [ZB](state/ZB.md) | The lead | 5 | When ZH's room is on dev: go on through its `giveTo` (it waits until the last agent has stopped), `unblock` for finished work that is blocked, and say... | **For the others**; ZH: `LeadPlan` scrolls inside the box you give it. Until Start the room's `plan` is empty: there is nothing to run; ZH: when a step has nobody who may take it, wait. The lead looks within half a second and brings somebody, or says what it needs; ZF: the bar stands over the bottom 90 px of the window, at every level; ZH: `whoGoesOn` and `goOn` in `src/shared/lead/go-on.ts` say who gets a stuck or blocked piece when you press on. Use them where you show the same choice |
| [ZP](state/ZP.md) | Proof | 2 | nothing listed | Nothing. Asked of ZH: let a merge by something else close a piece that was already dropped; **For other lanes**; Open it with `go({ level: 'proof', roomId, itemId })` from a press on the card. It unfolds from whatever was pressed last; `eventWords` in `one/proof/hops.ts` has the words for every event of a handover; `useRoomWaiting(itemId)` in `renderer/rules/ask-room.ts` says why a room's rule has not taken a piece |
| [ZS](state/ZS.md) | Split the styling | 1 | finished | For the lead: `verify:styles` does not hold CSS written beside a component to the token rules |
| [ZR](state/ZR.md) | Define a room | 2 | Nothing in wave 0. Wave 1 lanes build on both logs |  |
| [ZL](state/ZL.md) | Build the merge line | 5 | The lead updates RUN.md and the ownership map for the new files |  |
| [ZC](state/ZC.md) | Split the canvas, move the camera out of React | 3 | Nothing in this wave. ZF builds the four levels on `src/renderer/canvas/camera.ts`; its header is the guide |  |
| [ZM](state/ZM.md) | Build the material | 4 | finished |  |
