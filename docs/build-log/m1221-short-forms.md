# M1221: short forms of words, runs, changes and plans, made by rule

No model is asked. A short form says only what is in the content, in its own words or as a count of it, and what it leaves
out is counted. `forms.ts` and `change.ts` are the rules, `kinds.tsx` draws them.

| Thing | One line | Short |
|---|---|---|
| What somebody wrote | its first sentence | its first paragraphs, about 60 words |
| A command | the tool's own result line, else the first trouble, else how many lines | where it went wrong, and its last lines |
| A change | the line itself when it is one small line, else how much and where | the first dozen lines |
| A plan | how far it is, and what needs you | what needs you, then what is under way |

- Several results in one output: one that failed is told before one that passed. When the command itself failed, a line that
  says its tests passed is not told as the outcome.
- The whole change goes by file, with the number of each line, the sign written as well as coloured, and the part of a line
  that changed marked. Only the rows in view are on the page.

## Measured

5,000 changed lines: at most 53 rows on the page, and never an empty frame at 900 pixels a frame. Reading and shaping 50,000
lines takes about 0.1 s. It was 17 s until the search for a line's twin was given an end.

## Not done

- A merge's combined diff (`@@@`) is not read.
- The words of results are those of the English tools people use. Another tool's output shows its last lines and their number.
