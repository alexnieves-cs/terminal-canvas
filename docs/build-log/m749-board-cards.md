# M749: Board cards stack instead of spilling sideways

The Board pane's cards were broken whenever a column held more than a couple of cards. The column
list is a flex column in a scrolling pane, and a rail row may shrink, so every card was squeezed to
about 85px. The card's old one-line-row rule (`flex-wrap: wrap`) then broke its stack into
side-by-side columns, and the facts line (`flex: 1 0 100%`, a basis of the whole card's height in
a column) pushed the Focus and Show on canvas verbs off the card's right edge. The card's ticket
and agent ("FH-412 · Claude — recipe-exp…") were clipped mid-word.

Nothing in the board's list shrinks now (the same trap and fix as M740's strips), a card is a grid
whose lines span its width, and the two verbs share one row under the facts. `board-card.1`.
