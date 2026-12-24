# M1312: A key is found whatever stands against it

The scrubber every export, answer and shared view goes through (`src/shared/redact.ts`) looked for a key only at a word boundary. A letter, a digit, an underscore, a colour code or a line break written out as `\n` beside one hid it, and it left whole. Found by a reviewer of the phone's page (M1311).

## Decided

- **A key is known by its own beginning.** The boundary is gone from both ends of every pattern whose beginning is no word's ending.
- **Some keep "no letter before it"**: `Bearer`, `gh?_`, `sk-`, `sk_live_`, `npm_`, `hf_` and a JWT's `eyJ`. Without it "PasswordBearer", "keyJsonSchema.…", "highs_" before a hash, "task-…", "risk_test_…", "pnpm_" and "shelf_" would be taken for keys. A letter that ends an escape or a terminal code does not count as one, and a GitHub token made as they are made is known even then, as is a JWT whose middle part begins `eyJ` too.
- **Colours are taken out to look, and put back.** A search tool colours part of a key, which cut it in two. What is not a key keeps every code at its place, and a code inside what is replaced follows the placeholder. A code that moves the cursor parts two words, so it is left in. A window's title and a link's address are words, so they are read as words.
- **What is joined to the end of a key goes with it** when it could be more of the key. Nobody can tell where it ends.
- **Every pattern reads the text once.** The old one for addresses, and the one for private keys, began again at each possible start, so a long printed line could hold up the app.
- **An address with a password and no user** (`redis://:secret@host`) loses it too, but not in `http` and `https`, where that is how a port is written. One already scrubbed is not counted again.

## Not covered

A key with no beginning of its own (an AWS secret, a bare password) is still not known to be one. A private key cut off before its last line is not either, nor one cut in two by a colour written out as text. A word, a colour and then a key of the "no letter before" kinds that also has a colour inside it is not found, as before.

`worldText` (`src/shared/world-feed.ts`) keeps the first 2,000 characters and scrubs after, so a key or a private key that crosses that line can show its first part on a card. It did before this too, and it is not fixed here.

## Tested

`scripts/verify-one-redact.cjs`: each kind of key after and before everything that hid one, with colours inside it, a list of ordinary words that stay whole, and 400,000 characters of 40 awkward patterns.
