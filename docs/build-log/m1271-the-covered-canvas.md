# M1271: the canvas under the One zoom window draws nothing, and hidden conversations are not drawn at all

The 7.x app keeps running under the new window, because the agents live there. It also kept drawing: at eight to twelve
frames a second in the container with a quarter of the load, and until it stopped answering on a Mac.

**What it was, in the order of what it cost**
1. **Hidden transcripts.** Each covered chat drew its whole conversation at every word. Told once a second instead, it
   still got slower for as long as the agents worked, because a conversation only gets longer: 188 ms of script in a
   slow frame of a pinch after two minutes, and 11 ms since a covered transcript is held as it was (`useHeldWhileCovered`).
   Nobody saw this in a run of ten seconds. The measure has to work for minutes.
2. **Every word of every chat rendered the canvas**, through `useChatsVersion`. No reader across chats asks for the words
   so far, so they no longer move it. While covered, those readers hear five times a second and a chat's own once.
3. **Style, layout and paint of the whole app**: `content-visibility: hidden` on `.app`.

**What broke on the way**
- A `<webview>` in a skipped tree is told it is hidden. Its page stopped drawing, and an agent reading it got "loading"
  for good. An app with a web page open skips its other panels one by one instead (`one-speed.app.4`, `.5`).
- A scroll event is sent with the next frame. One that came after the cover, with new lines in the store, read as a
  person scrolling up, and the chat was no longer at its end afterwards (`one-speed.app.2`, `.3`, `.7`).
- The flag on `body` goes before the cover does: whoever catches up then asks an app that has a layout.
- `ResizeObserver` is quiet in skipped content, so a shell made narrower while covered keeps its wide layout until it is
  seen. No terminal is told a wrong size.

**On the Mac runner**, fifteen terminals and fifteen chats at work, 5 s a phase, 95 of 100 frames under / the longest, in ms.
Two different jobs, so read across a row with care: an empty page alone gave 33 in both.

| | dev before | first try, one run | this, with the new look (#339), three runs |
|---|---|---|---|
| floor | the app stopped answering | 18.1 / 19.9 | 19.0 / 99 |
| room | | 33.1 / 185 | 33.2 / 52 |
| a chat's screen | | 32.0 / 71 | 18.9 / 114 |
| a terminal's screen | | 31.5 / 100 | 19.0 / 99 |
| slide between rooms | | 51.8 / 117 | 34.3 / 282 |
| wheel in and out | | 67.4 / 135 | not measured, see below |
| pinch | | 184.7 / 464 (typical 132) | 99.4 / 1100 (typical 17) |
| press in, key out | | stopped answering | 149.4 / 1085 |

Runs 51499528706 and 51503753855 of `bench-panels`. The goal is 20 and 50, in every row. Rest is there but for its longest
frames, and movement is not.

**What is left**, from the profile of the slow frames: the covered canvas still renders about fifteen times a second and
that work falls in frames that move (10 to 50 ms of script); the graphics process takes 20 to 95 ms of a slow frame while
something moves; `Choice` measures itself at every render.

**Not measured or tested**: the wheel, because the runner's window is 677 px high, the floor is taller than that, and a
bare wheel then scrolls the floor instead of opening a room; an M-series Mac with a real screen; the night film and a
picture of the canvas taken while it is covered.
