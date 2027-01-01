# M1491: how long a room takes to be drawn for the first time, and why it stays as it is

Pressing a room that is not in the page yet builds it from nothing in the first frame of the flight. `scripts/bench-one.cjs`
now times that, six presses a run: what React does, what style and layout are left after it, and the time to the frame after.

**On the Mac runner** (run 53122344300, 15 terminals and 15 chats, about 490 things in the room, 18 presses each, medians):

| | dev | with the early layouts taken out |
|---|---|---|
| React, and any layout asked for in it | 18.5 ms | 19 ms |
| all, to the frame after | 43 ms | 48 ms |
| the longest | 143 ms | 130 ms |

**Tried and dropped.** In the Linux container more than half of a press was layout asked for too early, by five places one
after another: the floor's crossing, the choice's sliding mark, the height of every screen, the talk's scroll, the focus. With all five
waiting, a press cost 30 ms there, not 40. On the Mac nothing was gained, so none of it was kept: the layout is
needed anyway, and five places that wait for it are five more ways to draw a wrong first picture.

What is left of a first drawing is the room itself. Drawing fewer things in it is the way to make it cheaper.
