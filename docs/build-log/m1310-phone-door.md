# M1310: a door for your phone on your own network, and who may use it

The door and the pairing, with no page for the phone yet and nothing new on the screen. It is behind `labs.oneZoom`, and
off until a person turns it on.

## The channel, and what it asks of the person

Plain HTTP on a home network can be read and rewritten by anybody on it, and a page served that way has no `crypto.subtle`.
Four ways to a channel nobody else can touch were compared:

| Way | Why, or why not |
|---|---|
| **A certificate of the Mac's own, which the phone is told to trust** | Chosen. Nothing outside the house is involved, and the phone's own browser does the checking |
| Tap through the browser's warning | The person cannot tell this Mac's warning from an attacker's |
| A page on our website that talks to the Mac | A browser refuses to call a private address from there, and the site becomes part of what must be trusted |
| Tailscale, or a relay | Another account and another program. A later choice for use away from home |

It asks the person to do this once for each phone: send the certificate to the phone from the Mac (AirDrop for an
iPhone, so the network never carries it), install it, and on an iPhone also switch it on under Settings, General, About,
Certificate Trust Settings. Then scan the code.

A certificate a phone trusts is dangerous to leave about, so this one can do almost nothing. Its key signs the door's
certificate once and is thrown away inside that call. It is written to vouch only for this Mac's `.local` name and for no
address. It runs out after 800 days. Node cannot write certificates, so `phone-cert.ts` writes this one shape itself;
OpenSSL in strict mode, Node's reader and real handshakes check it.

## Decisions

- **HTTPS only.** Nothing listens in plain, not even to send somebody on.
- **No Strict-Transport-Security.** It covers every port of a name, and the name is the Mac's: the phone would stop opening the
  person's own `http://their-mac.local:5173` for a year. The cost: somebody who taps through a certificate warning is not stopped. The page's setup says never to. Wave 3's review should look at this again.
- **The network is known by its router** (address, hardware address, range), because macOS tells an app the Wi-Fi name only
  with location permission. It guards against carrying the Mac elsewhere, not against somebody copying a router.
- **The phone's key is two halves.** A cookie the page cannot read, and a word the page keeps and sends in a header. A cookie goes to
  every port of a name, so a site an agent runs on this same Mac would be handed it when it is opened on the phone, and a
  server can write any `Origin` it likes. The word is kept by origin, port and all, so that site never gets it. The Mac keeps only a hash
  of both, and looks it up on every request, so Remove works from the next word. A cost: Safari may clear the word after seven days of not opening the page, and then the phone pairs again, as the phone it was.
- **`Origin` is compared exactly.** Another server on the same Mac shares the name, and to a browser it is the same site.
- **One look that cannot name the network does not shut the door; two in a row do**, seconds apart. A different network shuts it at once.
- **The door's key is wrapped by the keychain directly**, not by the data key, whose reach is a closed list. No keychain, no door.
- **What was turned on stays on** after a restart, on that network only.
- **Taking something away waits for nothing.** Remove, hide the code and turn off act before whatever look is still waiting for a program or the keychain.
- **When every line is taken, the one longest without a key is dropped**, so neighbours holding lines cannot keep a paired phone out or cut it off. A phone in the middle of pairing can be dropped, and its code still works.
- **A network behind a shared virtual router** (some offices) has the same router address elsewhere, so two such networks with the same range look like one.
- **For whoever adds a verb that changes something:** a phone removed while it runs is not told the answer, and the verb still finishes. Look the phone up again before acting.
- **Not in the hosted version.** Main also runs under plain Node on a server; the door opens only in the main process of the app itself.
- Only the window can open the door, pair or remove (`one-phone.act.2`). There is no `tc` verb, setting or workflow node.

## Tested

`verify:one-phone`, over real TLS, with a second program guessing codes, sending a code twice at once, calling from another
site and another port, using another name for the Mac, sitting in the middle with a certificate of its own, and using a removed key.

Not tested: any real phone, a real Mac's network programs (their output is played back), the share menu, or the macOS firewall's question. The steps are in `docs/eight/state/YP.md`.
