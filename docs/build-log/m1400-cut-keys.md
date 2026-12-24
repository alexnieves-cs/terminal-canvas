# M1400: a key that the 2,000-character window cut in half no longer reaches a card

`worldText` writes every line an agent's card shows. It scrubs before it clips, so a clipped key cannot slip past
the scrubber. But it also takes only the first 2,000 characters before it scrubs, so a pasted file is not run through
every pattern, and that cut had no such care. The phone lane found it.

- A key across the cut lost its end, so it had no shape to match. Its first part showed when most of what stood before
  it was blank space. The word the window ends in is now left out.
- A private key longer than the window had a header and no footer, and is only found as a pair. A message that began
  with one showed its first lines. Everything after a header with no footer is now replaced.

One word as long as the whole window is still shown, or a line with no spaces would show nothing.

Check: `verify:feed` `world.feed.window.1`, at every place the cut can fall in a token and in a database address.
