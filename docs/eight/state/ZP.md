# ZP: proof

**Done**
- M1140: a room's rule lands finished work (`main/accept-rules.ts`, `one/proof/rule-accept.tsx`), and `one/proof/record.ts` writes a merge into the room.
- M1141: the proof: the receipt, the handover, the steps back through it, Accept and Send back.

**Next**
- Try the proof inside the camera once it is on dev: Escape, the keyboard, where the sheet stands. The last small fixes wait on the branch for the same pull request.

**Blocked**
- Nothing. Asked of ZH: let a merge by something else close a piece that was already dropped.

**For other lanes**
- Open it with `go({ level: 'proof', roomId, itemId })` from a press on the card. It unfolds from whatever was pressed last.
- `eventWords` in `one/proof/hops.ts` has the words for every event of a handover.
- `useRoomWaiting(itemId)` in `renderer/rules/ask-room.ts` says why a room's rule has not taken a piece.
