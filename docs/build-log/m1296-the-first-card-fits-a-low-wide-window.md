# M1296: the first card fits a wide, low window

The nightly Mac run was red for `first-way.10` from 24 December: 11 pixels of the first card were cut off at 1280 wide. The Mac runner's
screen is lower than the 800 the check asks for, so macOS gave it a window about 645 high, and a small Mac laptop gives the same.

- **Why it was cut.** The card's own height (432) fitted the room there was (445). But once a scrollbar had come for a moment, it took 15
  pixels of width, the words wrapped one more line, and the line kept the scrollbar there.
- **The fix.** In a window wider than 860 and no higher than 720 the card's headline is smaller and its parts are closer together. It is
  then about 340 high, and it fits down to 600, scrollbar or not.
- **The check** now asks for 1280 by 645 and 1280 by 600 on every machine, and says the height it really got.
