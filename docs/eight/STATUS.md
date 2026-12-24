<!-- Built by scripts/eight/tables.cjs from docs/eight/state/*.md. Do not edit: change your lane's state file. -->
# Where each lane is

From the state files merged into `dev`. For open pull requests too, run `npm run eight`.

| Lane | What | Done | Next | Blocked |
|---|---|---|---|---|
| YB | Browser control | | no state file yet | |
| [YR](state/YR.md) | Replay | 1 | The history with no screen: every file at every step, ending on exactly what git has | **By hand**; Nothing yet has pressed the door in the packaged app |
| YD | Three depths | | no state file yet | |
| [YA](state/YA.md) | Answer cards | 2 | The answer that grows out of the prompt bar | **By hand**; One question asked of a real planner on a Mac with Claude Code signed in; **For the others**; YV: `sayToLead` comes with the answer in the bar, in `src/renderer/one/answers/say.ts`; YL: `namesIn` in `src/shared/answers/ask.ts` finds what the bar will tint; YD: the cards are `Card` in `src/shared/answers/types.ts` |
| [YM](state/YM.md) | Room memory | 3 | The memory as a small sheet in the room |  |
| YG | Agents and plans | | no state file yet | |
| YV | Voice and menu bar | | no state file yet | |
| YS | Speed | | no state file yet | |
| [YL](state/YL.md) | Light and sound | 1 | M1281: the moments, in `one/feel/`: one list, one player, a switch for light and one for sound |  |
| [YF](state/YF.md) | First run | 2 | What to do with no agent installed: the practice room, inside the app | **By hand**; Agreed with YO: with no rooms, the first card shows only when the canvas has no panels and no tasks, and there was never a room or a "Not now" on this computer... |
| [YO](state/YO.md) | Move old work over | 1 | The move itself: a kept copy, undo, nothing starts, 7.0 still reads it | **For the lead**; The floor says of an unread room that it came from somewhere else. A moved one did not. "Nobody has looked this room over yet" is true of both...; What has no home in a room is listed in the build log, with how many layouts hold one |
| [YP](state/YP.md) | Phone view | 1 | The page on the phone and the pairing screen on the Mac | What waits and its proof need `decide` (YR); **By hand** (nobody has done these; they need a Mac and a phone); Turn it on. macOS may ask whether to let the app accept connections: allow it. `lsof -iTCP -sTCP:LISTEN` shows it on one address, not `*`; Send the certificate with AirDrop. The iPhone should offer to install a profile; its fingerprint must be the one the Mac shows. Switch it on under Certificate...; Open the address in Safari: no warning. Before step 2 there must be one; The same on Android: install it as a CA certificate, and see whether Chrome finds the `.local` name; Take the Mac to another Wi-Fi: it says it is closed, and opens again at home. Sleep it in between; **For other lanes**; The phone's own list of what it may ask is `verbs` in `createPhoneDoor`. Nothing reaches the window by another way |
| [ZS](state/ZS.md) | Split the styling | 1 | finished | For the lead: `verify:styles` does not hold CSS written beside a component to the token rules |
| [ZR](state/ZR.md) | Define a room | 2 | Nothing in wave 0. Wave 1 lanes build on both logs |  |
| [ZL](state/ZL.md) | Build the merge line | 5 | The lead updates RUN.md and the ownership map for the new files |  |
| [ZC](state/ZC.md) | Split the canvas, move the camera out of React | 3 | Nothing in this wave. ZF builds the four levels on `src/renderer/canvas/camera.ts`; its header is the guide |  |
| [ZM](state/ZM.md) | Build the material | 4 | finished |  |
| [ZF](state/ZF.md) | Camera and Floor | 3 | Look at the real room and proof under the camera, once they have landed |  |
| [ZH](state/ZH.md) | Room and handovers | 4 | Drive the room in the built app, with real agents again. So far this part was driven in the practice room |  |
| [ZV](state/ZV.md) | Live screens | 4 | finished |  |
| [ZB](state/ZB.md) | The lead | 7 | Wave 2: a name tinted while it is typed, which needs a change in ZM's `PromptBar.tsx` | **For the others**; ZH: `LeadPlan` scrolls inside the box you give it. Until Start the room's `plan` is empty: there is nothing to run; ZH: when a step has nobody who may take it, wait. The lead looks within half a second and brings somebody, or says what it needs; ZF: the bar stands over the bottom 90 px of the window, at every level; `whoGoesOn` in `src/shared/lead/go-on.ts` says who gets a stuck or blocked piece when you press on. The room's card and the plan both ask it |
| [ZP](state/ZP.md) | Proof | 2 | finished | Nothing. Asked of ZH: let a merge by something else close a piece that was already dropped; **For other lanes**; Open it with `go({ level: 'proof', roomId, itemId })` from the card, which carries `data-proof-of={itemId}`. The camera brings it; `eventWords` in `one/proof/hops.ts` has the words for every event of a handover; `useRoomWaiting(itemId)` in `renderer/rules/ask-room.ts` says why a room's rule has not taken a piece |
