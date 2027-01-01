# M1262: hold to talk to the lead, with speech turned into text on the Mac

Behind `labs.oneZoom`. In the menu bar panel you hold Space (with nothing typed) or the microphone, talk, and let go. The words appear
while you speak, they stay in the field until you have read them, and Enter sends them. The same works in the sentence for Send back.

- **Nothing is fetched before you ask.** The first press says what it needs: 141 MB from huggingface.co, once. Each file is held against a fixed sum.
- **No sound leaves the Mac and none is written down.** It goes from the panel's page through main to a process of its own, and is gone once it is text.
- **The microphone is open only while you talk to it:** while it is held, or, after a short press, until the next press. Letting go, Escape, Not now, a minute, or the panel going away closes it. The orb and the ring are lit, and it says so in words.
- **The answers can be read aloud** by a voice that is on this Mac. Off until turned on in Settings, Voice.

## What was compared

Eight spoken commands, made with a speech program in eight voices, on one core of a Linux machine. So it is a comparison, and no measure of how well a person's own voice does.

| | Size | License | What came out |
|---|---|---|---|
| **Moonshine base v2, English** (taken) | 141 MB | MIT | Fewest mistakes, with full stops. 0.14 s for each second of speech |
| Moonshine tiny v2, English | 44 MB | MIT | More wrong words |
| Moonshine base, the first version | 275 MB | MIT | No better, twice the size |
| Kroko streaming 2025 | 71 MB | CC BY-SA in its readme, its license file is empty | Close to as good |
| LibriSpeech streaming zipformer | 73 MB | Apache-2.0 | Capitals only, many wrong words |
| Parakeet 110M | 126 MB | CC BY 4.0 | Fast, more wrong words |

The engine is `sherpa-onnx` 2.0.4 (Apache-2.0, 16.9 MB, WebAssembly): nothing native to build or sign. Without it: Chromium's own speech recognition needs
a Google service, Apple's needs a native helper and is unproven in an unsigned app, `vosk-browser` is no longer looked after, `onnxruntime-web` is 150 MB and half of the work.

## Decisions worth knowing

- **The model hears a whole recording, so all of it is worked out again as more comes.** That is why a word on the screen can still change. It is also why one hold ends after a minute.
- **Given silence, the model makes words up.** So sound with nothing in it never reaches it, and the panel says that it heard nothing.
- **A short press goes on until the next one.** Not everybody can hold a key or a button. A minute is the most either way, and it says so.
- **Enter does nothing while it listens or writes down the last words,** and no spoken word presses anything. Accept and Allow stay presses.
- **The process has an empty environment,** because the app's own can hold keys. It ends after three minutes without use: the model holds half a gigabyte.
- **Chromium lists voices that are a service elsewhere.** Only a voice marked as this Mac's own reads an answer. With none, nothing is said.
- **macOS's own question takes the keyboard** and would have put the panel away. It stays, and asks you to hold again.

- **With the microphone open, a screen reader is meant to hear one word,** because through a speaker it would be written down. What was written, and what sends it, is read out when the microphone is closed.
- **An answer that comes while you talk is not read aloud,** for the same reason.

## What it does not do

- Understand anything but English.
- Listen from another app before the panel is open: Electron hears that a shortcut was pressed, and not that it was let go. Press the shortcut, then hold Space.
- Work in the app's own prompt bar yet. Only in the menu bar panel.
- Take typed letters from the press until the last words are there.
- Hear a second press that comes before the microphone is open. It asks to hold it.
- Close the panel when the new design is switched off while it listens. Losing the keyboard closes it, and a minute does.
- Check the sums again at each start. They are checked once, when the files come; after that only their sizes are.
- Know that the speech process cannot reach a network. Nothing in our part of it asks for one, and one reviewer watched a hold with `strace` and saw no connection; nothing outside the process forbids it.
- The checks use a recorded voice made by a speech program (Piper, libritts_r, CC BY 4.0) in place of a microphone. A person's voice, a real microphone and macOS's question are still to be tried by hand: `docs/eight/state/YV.md`.

Checks: `verify-one-voice-talk.cjs` (the built app with the real model, then the page by itself) and `verify-one-voice-model.cjs`.
