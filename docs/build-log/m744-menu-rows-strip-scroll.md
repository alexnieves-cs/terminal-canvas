# M744: Plain context-menu rows, and a selected strip that scrolls into view

Two small things a new user meets in the first minute.

**Context-menu rows.** The canvas's right-click menu reused the palette's worded verb
(`pf__verb--word`), which is a bordered pill. In a menu every row became a little box, so the menu
read as a stack of buttons instead of a list. Inside `.canvas-context__item` the word verb is now a
plain row: no border, full-width hover, the muted colour when disabled. The palette keeps its pills.
`menu-row.1`.

**Selected strip scrolls into view.** Selecting a strip in the rail's panels list unfolds its sheet
(folder, state, verbs). A strip near the bottom of the list unfolded below the fold, so the verbs it
had just offered were cut off. `RailPanelRow` now scrolls a selected, visible strip into view with
`block: 'nearest'` (a strip already in view does not move). One frame was not enough: the rows
around it keep changing height for a moment after a selection (the previous strip folds, the ask
band settles), so a `ResizeObserver` on the list's rows repeats the scroll for one second and then
lets go, so a person scrolling the list later is never pulled back. `strip-scroll.1`.

Checked by driving the web build with Playwright: select a strip, then the last strip in a long
list; the last strip's sheet ends inside the list.
