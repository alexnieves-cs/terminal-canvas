# README media

What is in this folder, where it came from, and how to add a real screen recording.

## What is here

| File | What it is |
|---|---|
| `logo.png` | `build/icon.png` at 256 px. |
| `night-film.gif` | M564. The app's own night film (`src/shared/night-film.ts`, drawn and encoded by `src/renderer/film/`) run on the sample night in `src/shared/night-film-sample.ts`, at 720 px and 8 fps. Regenerate it with `node_modules/.bin/electron scripts/film-sample.cjs` (ffmpeg on PATH). It replaced `tour.gif`, a slideshow of the design mockups. |
| `social-preview.png` | 1280×640 card for the repository's social preview (Settings → General → Social preview). |
| `screens/` | The README's, the landing page's and the guide's pictures, captured from `main` with the made-up Fernhill sample data. Each one's source is below. |

## The pictures in `screens/`

Every picture is a capture of the real interface in the dark theme, not a mockup, with sample data
that is made up (a recipe app called Fernhill, its FH tickets and folders under
`/Users/you/fernhill`). Re-take them after a change a visitor would see.

| File | Where it comes from | How to re-take it |
|---|---|---|
| `decisions.png`, `canvas.png`, `sessions.png`, `palette.png`, `watch.png` | The browser demo (`out/web`), the app's own interface with scripted agents. | `npm run build:web`, then `node_modules/.bin/electron scripts/readme-shots.cjs`. |
| `command.png`, `wires.png` | The desktop app with eight stand-in agents playing the scenes in `scripts/readme-scenes/`; the kits picture has its panels moved and wires drawn with the mouse. | `npm run build && npm run build:studio`, then `node scripts/readme-app-shots.cjs`. Run it after `build:web`, which clears the kits out of `out/web`. |
| `onboarding.png` | The Mac app, from the shot harness's `rd-onboarding` scene. | `SHOT_ONLY=rd-onboarding npm run shot`, then copy it from the shot folder. |

**All of them at once (M818):** `node scripts/guide-shots.cjs` on a Mac runs the three recipes above in the order that works and puts every picture in place. You do not usually run it by hand: on a release pull request (one that changes `version` in `package.json`), `.github/workflows/guide-shots.yml` runs it on a Mac runner and commits whatever changed back to that pull request's branch. A picture the guide or README shows has to be on the script's `MADE` or `KEPT` list (`verify:meta gd6.shots.1`).

Until M632 the README showed the visual check's goldens. That check and its goldens were
deleted in M727; `approval.png` (the review guide's picture) is the last of them, kept here.

## Recording a real demo (needs a Mac)

Agents need a real repository and real CLIs, so this is a hand step. A 60 to 90 second take that
shows the product's own story works best:

1. **Start.** Empty canvas, `Cmd+Option+N` (New task), type a sentence and pick a repository.
2. **Fan out.** Add a second agent (`Cmd+N` or the palette), drag from a port to spawn a connected
   test watcher, and let two agents work.
3. **Attention.** Wait for a permission prompt. Show the panel edge, the dock count and `Cmd+J` flying to it.
4. **Review.** Open the review layer on one agent, show the diff since it started, commit.
5. **Zoom out.** Pinch to the Plan tier, then Map, then back; optionally toggle the World lens.

Use a throwaway repo and an empty home-directory prompt so no secrets or private paths are on screen.
The canvas PNG export has no secret scrubber (see `docs/load-bearing.md`), and a recording has none either.

### Capture and convert

```sh
# Record with Shift+Cmd+5 (saves a .mov), then:
ffmpeg -i demo.mov -vf "scale=1280:-2,fps=30" -c:v libx264 -crf 24 -pix_fmt yuv420p -an demo.mp4

# Optional GIF for the top of the README (keep it under ~8 MB):
ffmpeg -i demo.mov -vf "fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" demo.gif
```

### Add it to the README

- **Video:** edit the README on github.com, drag the `.mp4` into the editor (it uploads and gives a
  `user-attachments` URL), and put that URL on a line of its own under the hero picture.
  GitHub plays it inline. Files over 10 MB need a paid plan; trim the take if it is refused.
- **GIF:** save it here as `demo.gif` and add `<img src="docs/assets/demo.gif">` in the same spot.

### Real still screenshots

See [The pictures in `screens/`](#the-pictures-in-screens) above.
