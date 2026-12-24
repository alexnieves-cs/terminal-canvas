# YP: phone view

**Done**
- M1310: the door on your own network and who may use it: `src/main/phone-*.ts`, `verify:one-phone`. Merged (#325).
- M1312: the app's scrubber finds a key whatever stands against it (`src/shared/redact.ts`, asked for by the lead). Merged (#337), `verify:one-redact`.
- M1311: the phone's page (`src/phone`), pairing in the settings sheet, what waits with its proof, Deny and "Send back, I'll explain at the Mac". `verify:one-phone-page`. Merged (#346).

**Paused** by Alex on 2026-12-24
- Pick up here: merge #349 (this file only) once `verify` and `line` are green. Nothing else is open in this lane.

**Next**
- Accept, Allow and Send back with a sentence are built and stay off (`PHONE_MAY`) until the wave-3 review has passed the channel.

**Known, and not this lane's file**
- `worldText` (`src/shared/world-feed.ts`) cuts at 2,000 characters before it scrubs, so a key across that line can show its first part on a card.

**By hand** (nobody has done these; they need a Mac and a phone)
1. Turn it on. macOS may ask whether to let the app accept connections: allow it. `lsof -iTCP -sTCP:LISTEN` shows it on one address, not `*`.
2. Send the certificate with AirDrop. The iPhone should offer to install a profile; its fingerprint must be the one the Mac shows. Switch it on under Certificate Trust Settings.
3. Open the address in Safari: no warning. Before step 2 there must be one.
4. The same on Android: install it as a CA certificate, and see whether Chrome finds the `.local` name.
5. Take the Mac to another Wi-Fi: it says it is closed, and opens again at home. Sleep it in between.
6. Pair by scanning the code with the camera app. The page opens in the browser, signed in, with rooms and what waits. Add it to the home screen and open it from there: iOS may keep that copy's storage apart, and then it says it is not connected.
7. Deny a request, and send one piece of work back. The Mac shows both at once.
8. Lock the phone for an hour, or close the Mac's lid: the page says it has lost the Mac, and what it shows is old.

**For other lanes**
- The phone's own list of what it may ask is `verbs` in `createPhoneDoor`. Nothing reaches the window by another way.
