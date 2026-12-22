import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync } from 'node:fs'
import { NO_RULES, parseAcceptRules, readDraft, RULE_USES_MAX, RULES_MAX, type AcceptRule, type AcceptRules, type AcceptRulesRead, type RuleSaveResult, type RuleUse } from '../shared/accept-rules'
import { writeFileAtomic } from './atomic-file'

/**
 * M960. Where the rules live: ONE file in the app's own folder, and nowhere
 * else. Not a setting, not a layout key, not a file in the repository, because
 * each of those can arrive from somebody else: a canvas is imported, a layout
 * is shared, a repository is cloned. Nothing that reads one of those writes
 * here (`verify:accept-rules rules.inert.1`).
 *
 * A file this version cannot read means NO rule is in force, and says so. It
 * is kept beside the new one when the person next writes a rule.
 */
export interface AcceptRulesStore {
  read(): AcceptRulesRead
  /** `root` is already the main tree's real path. An `id` replaces that rule. */
  save(raw: unknown, id?: string): RuleSaveResult
  remove(id: string): boolean
  pause(id: string, paused: boolean): boolean
  setOn(on: boolean): void
  /** Written BEFORE the merge, so a change can never land by a rule with no record of it. Throws when it cannot be written. */
  begin(use: RuleUse): void
  finish(useId: string, sha: string): void
  /** The merge did not happen. */
  drop(useId: string): void
}

export function createAcceptRulesStore(deps: { file: string; now?: () => number; onChanged?: () => void }): AcceptRulesStore {
  const now = deps.now ?? Date.now

  const read = (): AcceptRulesRead => {
    let text: string
    try {
      text = readFileSync(deps.file, 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { ...NO_RULES }
      return { on: false, rules: [], uses: [], problem: 'The saved rules could not be read, so none is in force.' }
    }
    let parsed: AcceptRules | null = null
    try { parsed = parseAcceptRules(JSON.parse(text)) } catch { parsed = null }
    return parsed ?? { on: false, rules: [], uses: [], problem: 'The saved rules are not a file this version reads, so none is in force.' }
  }

  const write = (next: AcceptRules): void => {
    writeFileAtomic(deps.file, JSON.stringify({ v: 1, on: next.on, rules: next.rules, uses: next.uses.slice(0, RULE_USES_MAX) }, null, 2), { mkdir: true, mode: 0o600 })
    deps.onChanged?.()
  }
  /** The state to write over. An unreadable file is moved aside once, never written on top of. */
  const current = (): AcceptRules => {
    const r = read()
    if (r.problem === undefined) return r
    try { renameSync(deps.file, `${deps.file}.bak`) } catch { /* nothing to keep */ }
    return { ...NO_RULES }
  }

  return {
    read,
    save(raw, id) {
      const d = readDraft(raw)
      if (!d.ok) return d
      const cur = current()
      const old = id === undefined ? undefined : cur.rules.find((r) => r.id === id)
      if (id !== undefined && old === undefined) return { ok: false, reason: 'That rule is gone. Write it again' }
      if (old === undefined && cur.rules.length >= RULES_MAX) return { ok: false, reason: `There are already ${RULES_MAX} rules` }
      // Editing a paused rule does not start it.
      const rule: AcceptRule = { id: old?.id ?? randomUUID(), ...d.draft, ...(d.label === undefined ? {} : { label: d.label }), ...(old?.paused === true ? { paused: true as const } : {}), createdAt: old?.createdAt ?? now() }
      try {
        write({ ...cur, rules: old === undefined ? [...cur.rules, rule] : cur.rules.map((r) => (r.id === rule.id ? rule : r)) })
      } catch (e) {
        return { ok: false, reason: `The rule could not be saved (${(e as NodeJS.ErrnoException).code ?? 'error'})` }
      }
      return { ok: true, rule }
    },
    remove(id) {
      const cur = read()
      if (!cur.rules.some((r) => r.id === id)) return false
      write({ ...cur, rules: cur.rules.filter((r) => r.id !== id) })
      return true
    },
    pause(id, paused) {
      const cur = read()
      if (!cur.rules.some((r) => r.id === id)) return false
      write({ ...cur, rules: cur.rules.map((r) => {
        if (r.id !== id) return r
        const { paused: _was, ...rest } = r
        return paused ? { ...rest, paused: true as const } : rest
      }) })
      return true
    },
    setOn(on) {
      const cur = read()
      // Unreadable rules are off already, and turning them on cannot make them readable.
      if (cur.problem !== undefined || cur.on === on) return
      write({ ...cur, on })
    },
    begin(use) {
      const cur = read()
      if (cur.problem !== undefined) throw new Error(cur.problem)
      write({ ...cur, uses: [use, ...cur.uses] })
    },
    finish(useId, sha) {
      const cur = read()
      if (cur.problem !== undefined) return
      write({ ...cur, uses: cur.uses.map((u) => (u.id === useId ? { ...u, sha } : u)) })
    },
    drop(useId) {
      const cur = read()
      if (cur.problem !== undefined) return
      write({ ...cur, uses: cur.uses.filter((u) => u.id !== useId) })
    }
  }
}
