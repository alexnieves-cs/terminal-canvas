# M1312: A key is found whatever stands against it

The scrubber every export, answer and shared view goes through (`src/shared/redact.ts`) looked for a key only at a word boundary. A letter, a digit, an underscore, a colour code or a line break written out as `\n` beside one hid it, and it left whole. Found by a reviewer of the phone's page (M1311).

## Decided

- **A key is known by its own beginning.** The boundary is gone from both ends of every pattern whose beginning is no word's ending.
- **Four keep "no letter before it"**: `sk-`, `sk_live_`, `npm_` and `hf_`. Without it "task-…", "risk_test_…", "pnpm_" and "shelf_" before a hash would be taken for keys. A letter that ends an escape or a colour code does not count as one.
- **Colours are taken out to look, and put back.** A search tool colours part of a key, which cut it in two. What is not a key keeps every code at its place. A window's title and a link's address are words, so they are read as words.
- **What is joined to the end of a key goes with it** when it could be more of the key. Nobody can tell where it ends.
- **Every pattern reads the text once.** The old one for addresses, and the one for private keys, began again at each possible start, so a long printed line could hold up the app.
- **An address with a password and no user** (`redis://:secret@host`) loses it too, and one already scrubbed is not counted again.

## Not covered

A key with no beginning of its own (an AWS secret, a bare password) is still not known to be one. A private key cut off before its last line is not either; the two places that cut text take care of that themselves.

## Tested

`scripts/verify-one-redact.cjs`: each of eleven kinds of key after 23 things and before 11, with colours inside it, a list of ordinary words that stay whole, and 400,000 characters of 40 awkward patterns.
