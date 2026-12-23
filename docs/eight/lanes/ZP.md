# ZP: Proof (M1140–M1149)

The moment the work is worth it: a finished piece unfolds into its receipt, and you accept it.

**Done when**
- A card opens into the real receipt (`receipt.ts`) where it stands: what was asked, what changed, which
  checks passed on this exact change, what it cost, what is still unproven.
- It also tells the handover: who built, who broke it and how, who fixed it, who read it cold and what they said, and
  every step that did not happen. From `room.handovers`, never from what an agent claims.
- You can walk back through how it was made, step by step, from what was recorded.
- **Accept merges it,** through the door Decisions uses today (`useDecisionAccept`), with every refusal it has. If the
  change moved while you read, nothing is accepted and you are shown the new one. Then record `accepted` with the merge.
- Send back takes your words and records `sent-back`; ZH's runner takes it from there.
- When the room's rule may accept (`ruleAccepts`), the work lands by itself from `proof/rule-accept.tsx`, always mounted. **That door does
  not exist yet.** `useDecisionAccept` waits for two presses, and main's `rules.consider` judges only saved accept rules. Extend main's
  (`src/main/accept-rules.ts`), which already reads the facts for itself, so a renderer can never claim them. The receipt says a rule did it.
- A merge that fails says why and what to do.

**Watch for**
- `ruleAccepts` is not a licence to merge (`m1030-room.md`). Two pieces accepted at once must not both land on a base neither
  was checked against.
- Unknown is a word we show. A number that was not measured is absent, never zero.
- Test with real git repositories, including one whose main branch moved.
