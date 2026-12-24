# M1311: The phone's page, and pairing on the Mac

Behind `labs.oneZoom`, off until turned on. The page a paired phone gets, what it may ask, and the screen on the Mac that shows the code.

## What there is

- **On the Mac**, a section in the settings sheet (`src/renderer/one/phone/PhoneSettings.tsx`): turn it on, put the certificate on the phone, show a code, the phones with Remove, start over.
- **On the phone** (`src/phone/`): what waits for you, the rooms, and one thing at a time: what was asked, what changed, how it went, the checks, what is not proven, and the answer at the thumb.
- **What a phone may ask** (`src/main/phone-verbs.ts`): the rooms and what waits, a short proof of one thing, an answer to it. Nothing else exists.

## Decided

- **It decides nothing itself.** Every answer goes through `state.decide.for('the phone', PHONE_MAY)` (M1210), which holds it to the version that was shown and gives one answer for one look.
- **Only Deny and "Send back, I'll explain at the Mac" are on.** Accept, Allow once and Send back with words are built, and switched off by one list, `PHONE_MAY` in `src/shared/phone-page.ts`. Moving a word to it is the third wave's review to do. The Mac refuses them whatever the page sends.
- **A lost answer is asked for again with the same key**, so a slow Mac, a dropped network and a double press all end in one answer. The page says something was done only when the Mac has said so.
- **With no window open on the Mac** the rooms are what was last saved, the page says so, and nothing can be answered.
- **What waits can be ten seconds old** when the Mac's window has just closed. An answer in that time is refused, and the page says why.
- **What an agent said is in quotation marks**, apart from what the app saw.
- **A code that turns out to be old changes nothing** on a phone that is already in.
- **A question, a plan and a sign-in** are listed and not opened: they are answered on the Mac.
- **The page is its own small bundle** with its own fonts and no address but the Mac's. An old page left open loads itself again when the Mac hands out another.
- **The QR code is made here** (`src/shared/phone-qr.ts`), because a library for one picture is a dependency to trust with a pairing code.
- **`decide` scrubs with the app's scrubber alone** (`src/main/decide.ts`, lent by lane YR). Its own marks after each escape are gone: they hid a key after a written-out colour code, and 100,000 backslashes in a request stopped the app for seven seconds.

## Tested

`verify:one-phone-page`: the code read back by a reader written from the standard, what leaves and what does not, what a phone may do, what the page does with a lost, late or refused answer, and the page against its own rules. The screens themselves have no automatic check; they were tried by hand.

By hand, the built app on Linux with a phone-sized Chromium and a program playing the attacker beside it: paired from the link, read a proof, pressed Send back twice (one record), denied a real agent's request, was removed and said so. The program replayed the answer (same result, still one record), sent Accept, Allow and words with a good key (refused), came from another site and another name, guessed 40 codes, and sat in the middle with its own certificate (the browser loaded nothing). For that run only, the container's network range was let through as a home network, and the finished work was made by hand.

Not tested: a real phone, a real Mac, Safari, Android. The steps are in `docs/eight/state/YP.md`.
