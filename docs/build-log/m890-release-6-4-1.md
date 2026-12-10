# M890: 6.4.1, the launch build

The first-run walk (M830) found two things every new user saw on the setup card in 6.4.0: each CLI
read "version unknown", and step 4 showed the raw id `start-work`. Both were fixed on dev (#191,
#192) with Alex's yes, and the plan thread asked for a 6.4.1 before the 15 Dec launch.

This bump is the release candidate: its merge commit on dev is the one sha that gets the full
harness (`verify-full.yml`) and the soak, and only that sha is merged into main and released. Later
dev commits don't come along. `package.json`, the README status line and `verify:meta version.1`
move together. `dates.json` gives the release date the changelog page and feed read.

## The carry-back (after the cut)

The release itself went through: both DMGs, both install checks, the first real build-provenance
attestation (Sigstore, attestation 79083071) and the cask bump on main. The last step, "Carry main
back into dev", warned "refusing to merge unrelated histories". The publish job's checkout is
shallow, and a later `--depth=500` fetch does not deepen the commit the checkout started from, so
main's history ended at a parentless commit. The step now unshallows instead. main was carried
into dev by hand in the same pull request.

Nothing owed.
