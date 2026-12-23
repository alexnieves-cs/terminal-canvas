# M1100: the canvas under the One zoom window hears no key and gets no menu command

With `labs.oneZoom` on, the 7.x app keeps running under the new window. Its forty-odd key listeners sit on
`window`, and `inert` does not stop those, so Delete removed a selected object nobody could see. Menu commands
(`canvas:tidy`, `spawn:open-sheet`, `attention:jump`) got through the same way.

## How it works

- **Keys: one gate on the page's `window`** (`src/renderer/covered.ts`). `main.tsx` installs it before any other key
  listener. While the canvas is covered, a `keydown` or `keypress` listener on `window` is not called, whoever
  added it and whenever. Listeners on an element are untouched: React, xterm and the new window are there.
  **So the new window listens on its own root, never on `window`.**
- **`document` has the gate for what was put there before the cover.** Radix hears Escape there. What is first added
  while covered is taken for the new window's own (its menus are Radix too) and is heard. One seen before keeps its
  side, because Radix takes a menu's listener off while another menu is open and then puts it back.
- **A closed menu of the current app is not mounted while covered** (`primitives/useForceMount.ts`). Three of them
  always were, and Radix gives Escape to the layer mounted last, open or not. They took every Escape, so nobody could
  leave a room by the keyboard. The gate alone was not enough: starting a chat from the new window mounts the
  inspector's again, and that counts as added while covered. They are back when the new window closes.
- **`keyup` goes through**, so a key held as the window opened is let go.
- **Menus: main sends the command to the window that is open** (`src/main/bootstrap/one-window.ts`). With the switch
  on, a menu row, the menu-bar item or a clicked notification becomes `one:command`, and the new window acts on it or
  says where it works. A notification for an agent in a room goes to that agent's screen. Reset and "Save panel as
  command" stop before their dialog.
- **Copy, paste, undo and redo go to what has the keyboard** (`src/renderer/covered-edit.ts`): a field, a terminal of
  the new window, or nothing. The canvas's own four listeners ask it first.
- The hosted tab's own keys stand in for the Mac menu, so they are marked `heardByBoth` and reach either window.
- `tc open`, routines and what an agent asks for still reach the canvas: that is work, and the canvas runs it.

## What it does not do

- `keyup` is not gated. With the workspace grid held open by ⌘G as the switch flips, letting go still changes workspace.
- A `document` key listener the current app first adds while it is covered is heard. Our own are named, with why that is
  safe, in `one-floor-keys.gate.4`. A person cannot open one under there, but a Radix layer that the app itself OPENS underneath while covered would take one Escape to close.
- In the hosted tab, a dialog that is already open when the new window opens loses the keyboard to it. A click
  still answers it.
- With the switch on, a key no longer skips the startup splash early. A click still does.
- If the new window has crashed, menu rows reach neither window until it is turned off.
- A notification for an agent that is not in this workspace says so. It does not switch workspace, as the current app does.
- "New task" only says where it works. The lead lane gives it a real answer.

## Tested

`verify:one-floor-keys` (plain node): the gate, and that no menu row or key listener goes round it.
`verify:one-floor-covered` (Electron, the real canvas): every shortcut in the registry and every bare key, with
something selected underneath, then the four edits in a field and in a terminal. Each has its positive: the same key
does act once the window is closed. Run on Linux under Xvfb. Not tested on a Mac, nor with the real menu bar clicked.
