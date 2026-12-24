# M1280: the new window has its settings, and names are tinted as you type them

Behind `labs.oneZoom`. Two things other lanes wait for, landed before the lane's own first feature.

## Settings (`renderer/one/settings/`)

One sheet, from the button beside "Back to the current app" and from ⌘, at every level. Until now the settings lay under the
new window and could not be reached. It holds the theme and the contrast, and says where everything else is.

- **Another lane fills its own section from its own folder.** At the top of its `index.tsx`:
  `fillSection('voice', VoiceSettings)`, from `../settings/sections`. The ids are `agents`, `browser`, `voice`, `phone`; their
  order and their headings are in `sections.ts`. A section nobody has filled is not shown.
- **Lines and what is kept.** `SwitchLine`, `ChoiceLine` and `Line` in `parts.tsx`; `useSetting(id)` in `use-setting.ts` gives the
  value, the way to change it, and why a change was not kept. `settingNow(id)` is for what is not drawn; the settings are read as the
  window opens, so it does not wait for the sheet.
- **⌘, is heard on the window's own root.** On `window` it would do nothing: the current app is covered and hears no key.
  Ctrl and a comma stay with a program in a terminal.
- **A modal sheet keeps its keys.** The camera went into a room behind the open sheet, the button that had opened it was gone, and
  after Escape no key was heard any more. Now no key but Tab leaves a modal, and the window itself is the last way back.
- **The top bar has a place for each.** The levels keep clear of the button and of the way back, whatever the room is called.

## Names in the prompt bar (`renderer/eight/PromptBar.tsx`)

`marks` tints and underlines names where they stand in the words. `onOpenMark` opens one: ⌘-click, ⌘Enter with the caret in it,
or a button that is next in the Tab order. The button has a line of its own in the bar, so it covers nothing, and it comes when
the caret is put in a name and not while one is being written.

- **A layer of the same words behind the field**, not a rich field: that would bring back pasted styling and lose undo.
  It has the field's own box. `eight.marks.1` measures each tint against the letters it belongs to, wrapped and scrolled; it
  caught a tint 6 px off as soon as the bar grew tall.
- **The caret is read from `selectionchange`.** React's `onSelect` waits for a key or the mouse, and dictated words come with neither.
  ⌘Enter asks the field itself: heard a moment late, it started work nobody meant to start.

`Switch` is new in `renderer/eight/controls.tsx`, with a mark inside so that colour is not the only sign.

## Not done

The switches for light and sound come with the light and the sound. Nothing here was tried with VoiceOver or on a real Mac.
