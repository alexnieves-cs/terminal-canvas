import type { JSX } from 'react'
import { useOf } from '@shared/accept-rules'
import type { PersistedWorkItem } from '@shared/work-items'
import { openSettingsPage } from '@renderer/settings/open'
import { useRules } from './rules-store'

/** True when a rule, and not the person, accepted this task. */
export function useByRule(item: Pick<PersistedWorkItem, 'id' | 'merged'> | undefined): boolean {
  const { uses } = useRules()
  return item !== undefined && useOf(uses, item) !== undefined
}

/**
 * M962. What a rule did with this task, in one line: the rule that accepted it,
 * in the words it had then, with the way to pause it; or why a rule about it
 * left it to the person. Nothing when no rule is about it.
 *
 * `noSettings`: where the Settings page cannot be seen, so a way to it would do nothing (M1141, the One zoom window).
 */
export function RuleNote({ item, noSettings = false }: { item: Pick<PersistedWorkItem, 'id' | 'merged'>; noSettings?: boolean }): JSX.Element | null {
  const rules = useRules()
  const use = useOf(rules.uses, item)
  if (use === undefined) {
    const why = item.merged === undefined ? rules.waiting[item.id] : undefined
    return why === undefined ? null : (
      <p className="rule-note" data-rule-note="waiting">Your rule left this to you: {why}.</p>
    )
  }
  // M1140. A room's rule is changed in its room: there is nothing to pause or delete here.
  if (use.room !== undefined) {
    return <div className="rule-note" data-rule-note="accepted"><p><strong>Accepted by its room's rule.</strong> {use.words}</p></div>
  }
  const rule = rules.rules.find((r) => r.id === use.ruleId)
  return (
    <div className="rule-note" data-rule-note="accepted">
      <p><strong>Accepted by your rule.</strong> {use.words}</p>
      {rule === undefined ? <p className="rule-note__quiet">You have deleted this rule since.</p>
        : rule.paused === true ? <p className="rule-note__quiet">This rule is paused.</p>
          : <button type="button" className="decide__button" data-rule-pause onClick={() => void window.canvas.rules.pause(rule.id, true)}>Pause this rule</button>}
      {!noSettings && <button type="button" className="decide__button" onClick={() => openSettingsPage('rules')}>See your rules</button>}
    </div>
  )
}
