# M890: 6.4.1, the launch build

The first-run walk (M830) found two things every new user saw on the setup card in 6.4.0: each CLI
read "version unknown", and step 4 showed the raw id `start-work`. Both were fixed on dev (#191,
#192) with Alex's yes, and the plan thread asked for a 6.4.1 before the 15 Dec launch.

This bump is the release candidate: its merge commit on dev is the one sha that gets the full
harness (`verify-full.yml`) and the soak, and only that sha is merged into main and released. Later
dev commits don't come along. `package.json`, the README status line and `verify:meta version.1`
move together. `dates.json` gives the release date the changelog page and feed read.

Nothing owed.
