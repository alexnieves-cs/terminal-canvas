# YP: Phone view (M1310–M1319)

On the sofa, with your phone: what needs you, its proof, and Accept.

**First pull request: the door and who may use it, with no page.** A small server in main, off by default, and pairing with a code shown on the Mac.

**Done when**
- Scan a code on the Mac, and the phone shows the rooms, what waits, a short proof (what was asked, what changed, what broke and was fixed, the run), and Accept, Send back
  with a sentence, Allow or Deny (see the next point for what is on at first). It is made for a thumb, in the app's look, light and dark.
- **Off until you turn it on.** It answers only on the network you turned it on for, stops when you turn it off or the app quits, and shows which phones are paired, with Remove.
- **Pairing is one phone at a time**, with a code that works once and runs out. A phone's key can be taken back at once. Everything is refused without one.
- The phone can do what is on that list and nothing else: no terminal, no files, no settings, no starting an agent.
- **Looking and Deny first.** Accept, Allow and Send back are built and stay off until the phone has a channel that nobody on the network can read or
  change, and the independent review in wave 3 has passed it. Allow then means once, and never for a plan or a sign-in, as in `phone-answers.ts` today.
  Send back waits too, because its sentence reaches an agent that runs commands: the first version has one fixed button with no text in its place, "Send back, I'll explain at the Mac".
- **Accept from the phone is the same accept:** the exact change is checked again, and one that moved since the phone drew it is refused.
- Lost network, a sleeping Mac or an old page is said plainly, and an answer is never sent twice.
- Tried in a phone-sized browser against the built app, with a second program on the network playing an attacker: guessing codes, another site's page calling the door,
  replaying an old answer, a name that points at the Mac (DNS rebinding), and
  **reading and changing the traffic**: swapping the page, taking the code, showing one proof while another is accepted.

**Watch for**
- Plain HTTP on your own network can be read and rewritten by others on it, and a page served that way has no `crypto.subtle`, so signing in the page is no
  answer. Compare the real ways to a trusted channel (a certificate of the Mac's own that the phone is told to trust, for one) and write down what you chose and what it asks of the person.
- The rooms run in the Mac's window. When it is not running, the phone says so and nothing can be decided. YV makes closing the window hide it.
- Everything sent passes `outward` and `redactSecrets`, like a phone alert does today (`src/main/phone-alerts.ts`, `phone-answers.ts`).
- What waits, its short proof and every answer go through the one door YR makes (`decide`). Do not write a second. Until it lands, build the server and pairing.
