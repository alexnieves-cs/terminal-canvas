# M1280: the new window has its settings, and names are tinted as you type them

Behind `labs.oneZoom`. Two things other lanes wait for, landed before the lane's own first feature.

## Settings (`renderer/one/settings/`)

One sheet, from the button beside "Back to the current app" and from ⌘, at every level. Until now the settings lay under the
new window and could not be reached. It holds the theme and the contrast, and says where everything else is.

- **Another lane fills its own section from its own folder.** At the top of its `index.tsx`:
  `fillSection('voice', VoiceSettings)`, from `../settings/sections`. The ids are `agents`, `browser`, `voice`, `phone`; their
  order and their headings are in `sections.ts`. A section nobody has filled is not shown.
- **Lines and what is kept.** `SwitchLine`, `ChoiceLine` and `Line` in `parts.tsx`; `useSetting(id)` in `use-setting.ts` gives the
  value, the way to change it, and why a change was not kept. `settingNow(id)` is for what is not drawn.
- **⌘, is heard on the window's own root.** On `window` it would do nothing: the current app is covered and hears no key.
  Ctrl and a comma stay with a program in a terminal.

## Names in the prompt bar (`renderer/eight/PromptBar.tsx`)

`marks` tints and underlines names where they stand in the words. `onOpenMark` opens one: ⌘-click, ⌘Enter with the caret in it,
or a button that stands over the bar while the caret is there and is next in the Tab order.

- **A layer of the same words behind the field**, not a rich field: that would bring back pasted styling and lose undo.
  It has the field's own box. `eight.marks.1` measures each tint against the letters it belongs to, wrapped and scrolled; it
  caught a tint 6 px off as soon as the bar grew tall.
- **The caret is read from `selectionchange`.** React's `onSelect` waits for a key or the mouse, and dictated words come with neither.

`Switch` is new in `renderer/eight/controls.tsx`, with a mark inside so that colour is not the only sign.

## Not done

The switches for light and sound come with the light and the sound. Nothing here was tried with VoiceOver or on a real Mac.
