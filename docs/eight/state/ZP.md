# ZP: proof

**Done**
- M1140: a room's rule lands finished work (`main/accept-rules.ts`, `one/proof/rule-accept.tsx`), and `one/proof/record.ts` writes a merge into the room.
- M1141: the proof: the receipt, the handover, the steps back through it, Accept and Send back. It is a level of the camera, between the top and the prompt bar.

**Next**
- Nothing.

**Blocked**
- Nothing. Asked of ZH: let a merge by something else close a piece that was already dropped.

**For other lanes**
- Open it with `go({ level: 'proof', roomId, itemId })` from the card, which carries `data-proof-of={itemId}`. The camera brings it.
- `eventWords` in `one/proof/hops.ts` has the words for every event of a handover.
- `useRoomWaiting(itemId)` in `renderer/rules/ask-room.ts` says why a room's rule has not taken a piece.
