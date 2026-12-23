# M1042: the prompt bar, the controls and the surfaces

The still parts of [lane ZM](../eight/lanes/ZM.md), in `src/renderer/eight/`.

**The prompt bar** grows with its text to about six lines, then scrolls. Past one line the words take the
whole width and the buttons drop under them. That makes the box wider, so the same words can fit one line
again. Whether to fold is always asked of the narrow width, or the bar would flip on every key
(`eight.prompt.4`). Enter sends, Shift and Enter breaks the line, and Enter that picks a word
in a Japanese or Chinese keyboard does neither. With nothing to send, the button puts you in the field.

It takes a pasted or dropped file when the host gives `onFiles`. A drop stops there, because the canvas
behind opens a dropped file as a panel. A spreadsheet cell arrives as words and a picture of the words, and
the words win. In the app a paste is a menu command and never a browser paste: text is already served by
`canvas/draft-focus.ts`, and `appPasteboard()` asks main for a picture.

The moving ring is a square of color *turning* behind a pill-shaped hole. Animating the angle of a
conic gradient looks the same and repaints the bar and its glow on every frame.

**The rest:** `Button`, `IconButton`, `Chip`, `Choice` (a radio group), `Card`, `Sheet`, `BroughtCard`,
`Headline`, `LeadLine`. `Sheet` goes over the canvas without freezing it; `modal` keeps Tab inside.

**The rule for new CSS.** `verify:styles` reads only the split 7.x sheets, so `eight.css.1` to `.3` hold every
stylesheet of the new design, wherever it is: no color outside `tokens.css`, sizes from `--z-fs-*`, and no
token that is not declared. A sheet counts when it is in `eight/`, when it names `[data-eight]`, or when a
component that uses these parts imports it. Shown red on a planted sheet in `shell/`.
