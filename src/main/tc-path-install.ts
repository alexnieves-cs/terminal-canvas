import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { tcPathPlan, type TcPathPlan } from '../shared/tc-path'

/** M852 (WF1). The plan for this machine: the profile is read as it stands now. */
export function planTcOnPath(where: { home: string; shell: string | undefined; binDir: string }): TcPathPlan {
  const file = tcPathPlan({ ...where, profileText: '' }).file
  let profileText = ''
  try { profileText = readFileSync(file, 'utf8') } catch { profileText = '' }
  return tcPathPlan({ ...where, profileText })
}

/**
 * The write behind the one button, after a yes. Re-plans first, so a second
 * press (or a profile edited meanwhile) is a no-op rather than a second line.
 * Appends only; the profile's own lines are never rewritten.
 */
export function installTcOnPath(where: { home: string; shell: string | undefined; binDir: string }): { kind: 'added' | 'present'; file: string } | { kind: 'refused'; file: string; reason: string } {
  const plan = planTcOnPath(where)
  if (plan.kind === 'refused') return { kind: 'refused', file: plan.file, reason: plan.reason }
  if (plan.kind === 'present') return { kind: 'present', file: plan.file }
  mkdirSync(dirname(plan.file), { recursive: true })
  appendFileSync(plan.file, plan.text)
  return { kind: 'added', file: plan.file }
}
