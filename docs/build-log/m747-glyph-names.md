# M747: Symbol buttons say what they do to a screen reader

The panel's `⋯` menu button had a `title` but no `aria-label`, so its accessible name was its text:
a screen reader announced "midline horizontal ellipsis". The Orchestrate view's island `▲`/`▼`
reorder buttons had the same gap. Each now carries a plain name ("More", "Move up", "Move down").

A scan of the web build (every button, link, tab, menu item and field on the canvas, Sessions,
Command, Review and Settings) found no other control without a name.

Two tooltips the M647 em-dash pass had left with a stray comma ("presentation only, and, nothing is
dispatched", "this session only, and, nothing is recorded") now read as sentences.

`glyph-name.1` (verify:a11y) fails any renderer `<button>` whose only text is one or two symbol
characters and that has no `aria-label`.
