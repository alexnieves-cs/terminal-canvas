# M1242: what a room has learned is a sheet you read in one look and change in place

The rules from M1241 have a screen. The room's side panel shows the newest two, and says so when something waits for your
yes. A press opens the sheet.

## What it shows

- **Could be a rule**: your own words when you sent the work back, who fixed it, and one sentence to change, approve or drop.
- **Every agent here is given these**: each rule as a sentence, what taught it, who has been given it, and when it last came
  up in a check. Change it where it stands, lend it to every room, or remove it. One nobody has needed for a month asks
  whether it is still a rule.
- **From other rooms**, with the room each belongs to, and **notes**, which are what agents wrote down. Whoever builds,
  breaks or fixes here is given the newest of them as a report. Whoever reads a change cold is not, and no agent is told one
  that came with an imported room. Your press makes one a rule.

Everything you do there can be taken back once from the foot of the sheet.

## Decisions

- **No settings.** There is no switch and no list of kinds. A rule is a sentence.
- **A suggestion never opens the sheet by itself.** The lines in the side panel turn the colour of what needs you and say it.
- **A finding that breaks a rule is marked by the app** ("Breaks a rule you made"), from the rules it gave out. An agent that
  only writes that sentence does not get the mark.

- **Somebody else can change a rule while you write.** The sheet then says what it says now, or that it was removed, and
  gives your words back.
- **A double click is one press.** What you remove goes, and the next rule comes up under the pointer.

## Limits

- Undo holds the last thing you did while the sheet is open. Older moves stay in the room's record.

## Checks

`scripts/verify-one-memory-sheet.cjs` drives the real room with real keys: approving, dropping, changing, adding, lending,
Escape at each step, and that a waiting suggestion is reached without scrolling at three window sizes.
