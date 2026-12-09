# M742: the zoomed-out canvas says each thing once

Found by pulling the browser build back to Plan (Fit all, about 27%).

## A Plan card said its state twice

`PlanCard` drew the state pill and then `planStatusSentence`, which falls back to the state word
when the panel has no last line. A fresh or unstarted panel showed "not started" twice, one under
the other, and the second copy was cut off at the card's foot. The sentence line now draws only
when it is news (the last line). `planStatusSentence` is unchanged (`rd-l-c.sentence.1`);
`rd-l-c.sentence.2` pins the card.

## Every task had two labels

M303 drew task hulls at the near tiers as a dashed box with the title on its edge; M442 added
`.task-region`, a dashed box with a chip (title, ticket, agent count) on the same task. Both kept
painting: two dashed boxes, a stray letter of the hull title peeking out beside the chip at 100%,
and overlapping text at Plan. The hull now paints nothing at the near tiers (it stays in the DOM,
because the placer and `scripts/lib/place-probe.cjs` read its rect as an obstacle), and the region
chip is counter-scaled to a steady size on screen down to a fifth zoom, so the task's name stays
readable at Plan, as the hull title used to be. `rd-l-c.region.1`.

No goldens are re-taken here (hand-run, being re-baselined as a set by another thread).
