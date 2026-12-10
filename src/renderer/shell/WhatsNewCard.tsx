import { useState, type JSX } from 'react'
import { WHATS_NEW_KEY, whatsNewCard, whatsNewDecision, type WhatsNewCard as Card } from '@shared/whats-new'
import type { StartupInput } from '../canvas/splash'

/* M834 (FR5). "What's new", once after an update and never on a first install.
   The rules are in shared/whats-new.ts; this file only reads the inputs,
   writes the answer down and draws the card.

   The notes SHIP INSIDE THE APP: the same docs/release-notes files the
   changelog page is built from, bundled as text at build time. The renderer's
   CSP is 'self', and a card that fetched its notes would say nothing offline,
   which is when a person who just updated is most likely to have opened it. */
const NOTES = import.meta.glob('../../../docs/release-notes/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

function notesFor(version: string): string | undefined {
  return NOTES[`../../../docs/release-notes/${version}.md`]
}

/** Decided once, at mount, and written down at once (like the splash), so a crash while it is up cannot replay it. */
function decide(startup: StartupInput | undefined): Card | null {
  if (startup === undefined) return null
  let seen: string | null = null
  let onboardingDone = false
  try {
    seen = window.localStorage.getItem(WHATS_NEW_KEY)
    onboardingDone = window.localStorage.getItem('tc.onboarding.done') === '1'
  } catch { return null }
  const d = whatsNewDecision({ seen, splashLast: startup.lastVersion, onboardingDone, version: startup.version, harnessOff: startup.harnessOff })
  if (d.write !== null) {
    try { window.localStorage.setItem(WHATS_NEW_KEY, d.write) } catch { /* the card may show again; nothing worse */ }
  }
  return d.show ? whatsNewCard(startup.version, notesFor(startup.version)) : null
}

export function WhatsNewCard({ startup }: { startup?: StartupInput }): JSX.Element | null {
  const [card, setCard] = useState<Card | null>(() => decide(startup))
  if (card === null) return null
  return (
    <aside className="whats-new" data-whats-new={card.version} role="status" aria-label={`What's new in ${card.version}`}>
      <span className="whats-new__kicker">What's new in {card.version}</span>
      {card.summary !== '' && <p className="whats-new__summary">{card.summary}</p>}
      {card.items.length > 0 && (
        <ul className="whats-new__items" aria-label={card.heading ?? undefined}>
          {card.items.map((item) => <li key={item}>{item}</li>)}
          {card.more > 0 && <li className="whats-new__more">and {card.more} more</li>}
        </ul>
      )}
      <button type="button" className="pf__verb pf__verb--word whats-new__ack" data-whats-new-ack onClick={() => setCard(null)}>Got it</button>
    </aside>
  )
}
