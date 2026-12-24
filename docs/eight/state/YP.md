# YP: phone view

**Done**
- M1310: the door on your own network and who may use it: `src/main/phone-*.ts`, `verify:one-phone`. No page yet.

**Next**
- The page on the phone and the pairing screen on the Mac.
- What waits, its proof, Deny and "Send back, I'll explain at the Mac", through YR's `decide`.

**Blocked**
- What waits and its proof need `decide` (YR).

**By hand** (nobody has done these; they need a Mac and a phone)
1. Turn it on. macOS may ask whether to let the app accept connections: allow it. `lsof -iTCP -sTCP:LISTEN` shows it on one address, not `*`.
2. Send the certificate with AirDrop. The iPhone should offer to install a profile; its fingerprint must be the one the Mac shows. Switch it on under Certificate Trust Settings.
3. Open the address in Safari: no warning. Before step 2 there must be one.
4. The same on Android: install it as a CA certificate, and see whether Chrome finds the `.local` name.
5. Take the Mac to another Wi-Fi: it says it is closed, and opens again at home. Sleep it in between.

**For other lanes**
- The phone's own list of what it may ask is `verbs` in `createPhoneDoor`. Nothing reaches the window by another way.
