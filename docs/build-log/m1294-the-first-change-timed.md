# M1294: the first change, timed with a real agent: under three minutes in the middle of five runs

*Lane YF, 2026-12-24. Behind `labs.oneZoom`.*

The brief asks for ten minutes, by the middle of five runs in the built app with a real agent (Claude Code, already signed in).
`TC_LIVE_HERE=1 TC_LIVE_READ=5 xvfb-run -a node scripts/one-first-live.cjs` starts with an empty profile, presses what a person
would press, and waits five seconds before each press or answer. Seconds from the first card to the accepted change:

| Run | Plan started | Built | Held | Read | Accepted |
|---|---|---|---|---|---|
| 1 | 15 | 53 | 110 | 152 | 176 |
| 2 | 16 | 52 | 96 | 128 | 151 |
| 3 (broken once, fixed) | 17 | 61 | 164 | 202 | 218 |
| 4 | 16 | 60 | 100 | 140 | 155 |
| 5 | 16 | 51 | 107 | 143 | 158 |

**The middle one is 158 seconds.** All five ended in an accepted change. With no pauses, two runs before
these took 92 and 93. Which model it was is said in the lane's report and not here.

**Where the time goes.** Breaking (40 to 57 seconds when nothing is found, 103 with a fix), building (34 to 43) and the cold
reading (32 to 42). The plan is on its way to agents after about 16, ten of them pauses, and the proof to the last press takes 15 or 16, again mostly pauses.

**What this does not show.** It ran in a Linux container and not on a clean Mac, with the agent already installed and signed in:
installing and signing in come on top, and nobody has timed them. A script pressed, so it also does not show whether a person
knows what to press. In four of the five no agent broke another's work, so the person met the breaking and not what it finds.
