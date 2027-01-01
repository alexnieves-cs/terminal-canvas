# M1285: the light on paper is a gradient and not a blur

Lane YS measured thirty busy agents on a Mac. The soft light inside the edge of every card (`--z-edge`, and the amber one of what needs
you) was an inset shadow with 44 and 64 px of blur, and the page waited for it to be drawn again in every frame of a zoom. Without it a
pinch went from 81 to 52 ms, a flight from 98 to 67 and a slide from 50 to 33 (95 of 100 frames under; hosted Macs swing a lot, so it is
the direction that counts). The drop shadows made no clear difference and stay.

- `--z-glow` and `--z-glow-need` are the same light as plain gradients. Their stops are worked out from how the blur fell off, so it looks the same.
- The edges keep their two sharp 1 px lines, which cost nothing.
- Paper asks for it: `background: var(--z-glow), var(--z-sheet)`. The cards, sheets, the prompt bar, the floor's cards, a room's two
  panels and the lead's answer do. Small pills, the two cards seen once (first
  run, moving in), the amber bar for rooms that could not be read, the folding proof and the phone page no longer carry it. In the dark
  the pill above the prompt bar is a little flatter for it, which shows only side by side.
- When a card on the floor starts to need you, its paper and edge still turn amber slowly, but this light is there at once: a gradient does
  not fade. The slow ring and the light over the ground are what you notice.
- With Increase contrast there is none, as before.

Measured by YS on a Mac, old and new in turns in one job, thirty agents at work, 95 of 100 frames under: floor at rest 32.5 to 18.9 ms,
a screen 33.7 to 20, slide 64.7 to 48.3, pinch 122.9 to 81.6, flight 96.7 to 66.8. A room at rest and a terminal are the same. The wheel
zoom could not be measured there.

Checks: `eight.glow.1`, and `eight.contrast.2` measures text on the new light.
