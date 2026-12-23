# M1022: your own paste goes into a terminal you took over, at once

A paste on the canvas went through `handle.paste`, the door the app's own messages use. While a person has a
terminal (M1120) that door holds what comes, so their paste waited behind the app until they handed it back. The
same happened for the moment a message is on its way in. `useCanvasClipboard.ts` now calls `registry.pasteByHand`,
for text and for a picture's path. The context menu's Paste is the same function.

A file dropped on a terminal (`useDropVerbs.ts`) and a row of the file tree sent to one (`useFileTree.ts`) had the
same fault and the same fix.

Messages keep `handle.paste`, and so wait while a person has the terminal: a handoff, an opening context, the
`type` line (`palette-actions/executor.ts`), and two a person starts themselves, a prompt picked in the palette
(`palette-actions/prompts.ts`) and a reply typed on the Sessions page (`CenterPages.tsx`). Neither of those two says
that it waits.

`verify-canvas-paste.cjs` runs the real clipboard hook on the real registry; checks 2, 3 and 5 fail on the code
before. Check 5 reads the drop and the tree as text.
