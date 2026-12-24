import type { CheckRecord } from '../check-evidence'
import { isRecord } from '../guards'
import { parseReviewIdentity, sameReviewIdentity, type ReviewIdentity } from '../review-identity'
import { ruleText } from './learned'
import { roomLine, roomText } from './text'
import {
  FINDINGS_MAX, ROOM_LINE_MAX, ROOM_RULES, ROOM_TEXT_MAX, ROOM_WHY_MAX, isAgentId, isRoomId, isTime,
  type HandoverCheck, type HandoverEvent, type HandoverMerge, type RoomRule, type RuleSaid, type WorkRisk
} from './types'

/**
 * M1030. One handover event, read whole or not at all: an event missing a
 * field is a different event. `applyEvent` reads every event through this,
 * new or stored, so what is kept in memory is already what a saved file gives
 * back, scrubbed. Blank words pass here and are refused there, with a reason.
 */

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isWho = (v: unknown): v is 'lead' | 'you' => v === 'lead' || v === 'you'
/** A record's key is its panel's id with a source and a time round it. */
const KEY_MAX = 300
/** A room's own rules and those lent to it. */
const SAID_RULES_MAX = 60
const RISKS: readonly WorkRisk[] = ['low', 'medium', 'high', 'unknown']

function check(raw: unknown): HandoverCheck | null {
  if (!isRecord(raw)) return null
  const tested = parseReviewIdentity(raw.tested), change = parseReviewIdentity(raw.change)
  if (tested === undefined || change === undefined || !isRoomId(raw.panelId) || !isStr(raw.key) || raw.key.length > KEY_MAX || !isStr(raw.command) || !Number.isInteger(raw.exitCode) || !isTime(raw.startedAt) || !isTime(raw.at)) return null
  return { key: roomLine(raw.key, KEY_MAX), panelId: raw.panelId, command: roomText(raw.command, ROOM_TEXT_MAX), exitCode: raw.exitCode as number, startedAt: raw.startedAt, at: raw.at, tested, change, ...(isStr(raw.outputId) && raw.outputId.length <= KEY_MAX ? { outputId: roomLine(raw.outputId, KEY_MAX) } : {}) }
}

function merge(raw: unknown): HandoverMerge | null {
  return isRecord(raw) && isStr(raw.into) && isStr(raw.sha) && isTime(raw.at) ? { into: roomLine(raw.into, ROOM_LINE_MAX), sha: roomLine(raw.sha, ROOM_LINE_MAX), at: raw.at } : null
}

const texts = (raw: unknown, max: number): string[] | null =>
  Array.isArray(raw) && raw.length <= max && raw.every((x) => typeof x === 'string') ? (raw as string[]).map((x) => roomText(x, ROOM_TEXT_MAX)).filter((x) => x !== '') : null

/** One that cannot be read costs itself: it is about a rule, and the report it is in is still a report. */
const ruleSaid = (raw: unknown): { rules?: RuleSaid[] } => {
  const out = (Array.isArray(raw) ? raw : []).slice(0, SAID_RULES_MAX).flatMap((r): RuleSaid[] => (!isRecord(r) || !isRoomId(r.noteId) || !isStr(r.text) || typeof r.kept !== 'boolean' ? [] : [{ noteId: r.noteId, text: roomText(r.text, ROOM_TEXT_MAX), kept: r.kept, ...(isStr(r.how) && roomLine(r.how, ROOM_WHY_MAX) !== '' ? { how: roomLine(r.how, ROOM_WHY_MAX) } : {}) }]))
  return out.length === 0 ? {} : { rules: out }
}

export function parseHandoverEvent(raw: unknown): HandoverEvent | null {
  if (!isRecord(raw) || !isTime(raw.at)) return null
  const at = raw.at
  const change = parseReviewIdentity(raw.change)
  const text = (v: unknown): string => (typeof v === 'string' ? roomText(v, ROOM_TEXT_MAX) : '')
  switch (raw.kind) {
    case 'changed':
      if (change === undefined || (raw.agent !== undefined && !isAgentId(raw.agent)) || (raw.panelId !== undefined && (!isRoomId(raw.panelId) || raw.agent === undefined)) || (raw.by !== undefined && raw.by !== 'you') || (raw.agent !== undefined && raw.by !== undefined)) return null
      return { kind: 'changed', at, change, ...(raw.agent === undefined ? {} : { agent: raw.agent as string }), ...(raw.panelId === undefined ? {} : { panelId: raw.panelId as string }), ...(raw.by === undefined ? {} : { by: 'you' as const }) }
    case 'updated': {
      const conflicts = texts(raw.conflicts, 200)
      return change === undefined || !isStr(raw.from) || roomLine(raw.from, ROOM_LINE_MAX) === '' || conflicts === null ? null : { kind: 'updated', at, change, from: roomLine(raw.from, ROOM_LINE_MAX), conflicts }
    }
    case 'blocked': return { kind: 'blocked', at, why: roomLine(text(raw.why), ROOM_WHY_MAX) }
    case 'sent-back': return raw.by === 'you' ? { kind: 'sent-back', at, by: 'you', words: text(raw.words) } : null
    case 'dropped': return isWho(raw.by) ? { kind: 'dropped', at, by: raw.by, why: roomLine(text(raw.why), ROOM_LINE_MAX) } : null
    case 'undone': return isWho(raw.by) ? { kind: 'undone', at, by: raw.by } : null
    case 'accepted': {
      const merged = merge(raw.merged)
      if (merged === null) return null
      if (raw.by === 'outside') return { kind: 'accepted', at, by: 'outside', merged }
      if (change === undefined) return null
      if (raw.by === 'you') return { kind: 'accepted', at, by: 'you', change, merged }
      return raw.by === 'rule' && ROOM_RULES.includes(raw.rule as RoomRule) && RISKS.includes(raw.risk as WorkRisk) ? { kind: 'accepted', at, by: 'rule', rule: raw.rule as RoomRule, risk: raw.risk as WorkRisk, change, merged } : null
    }
  }
  if (!isAgentId(raw.agent) || (raw.panelId !== undefined && !isRoomId(raw.panelId))) return null
  const from = { at, agent: raw.agent, ...(raw.panelId === undefined ? {} : { panelId: raw.panelId as string }) }
  if (raw.kind === 'assigned') return isWho(raw.by) ? { kind: 'assigned', ...from, by: raw.by } : null
  if (change === undefined) return null
  const said = text(raw.said) === '' ? {} : { said: text(raw.said) }
  switch (raw.kind) {
    case 'built': return { kind: 'built', ...from, change, ...said }
    case 'fixed': {
      const rule = isStr(raw.rule) ? ruleText(raw.rule) : null
      return { kind: 'fixed', ...from, change, ...said, ...(rule === null ? {} : { rule }) }
    }
    case 'read': return typeof raw.clean === 'boolean' ? { kind: 'read', ...from, change, clean: raw.clean, said: text(raw.said), ...ruleSaid(raw.rules) } : null
    case 'found': {
      const findings = texts(raw.findings, FINDINGS_MAX)
      const run = raw.check === undefined ? undefined : check(raw.check)
      const on = raw.on === undefined ? undefined : parseReviewIdentity(raw.on)
      if (findings === null || run === null || (raw.on !== undefined && on === undefined)) return null
      return { kind: 'found', ...from, change, findings, ...(run === undefined ? {} : { check: run }), ...(on === undefined ? {} : { on }), ...ruleSaid(raw.rules) }
    }
    case 'held': {
      const checks = Array.isArray(raw.checks) ? raw.checks.map(check) : [null]
      const required = texts(raw.required, 50)
      return checks.includes(null) || required === null ? null : { kind: 'held', ...from, change, checks: checks as HandoverCheck[], required, ...said, ...ruleSaid(raw.rules) }
    }
    default: return null
  }
}

/** What was asked for: a command with a mark of the shell's in it is run as `/bin/sh -c <command>` (`watcherArgv`), and recorded that way. */
const asked = (command: string): string => /^\/bin\/sh -c ([\s\S]*[&|;<>$`*?(){}"'\\][\s\S]*)$/.exec(command)?.[1] ?? command

/**
 * A `CheckRecord` as evidence about `now.change`, or null when it is not any:
 * no exit code, no content it is known to have run on, no start time, or the
 * folder has moved since. The start is read from the record's key, the only
 * place it is kept.
 *
 * `now` is what the folder holds as this is said, read twice: `change` from
 * where the lane began, and `here` from the commit the run was stamped
 * against (`r.tested.base`, the question `bindCheckFreshness` asks). A record
 * whose freshness nobody has read is not evidence, so `here` has no default.
 */
export function handoverCheckOf(r: CheckRecord, now: { change: ReviewIdentity; here: ReviewIdentity | undefined }): HandoverCheck | null {
  const startedAt = Number(/:(\d+)$/.exec(r.key)?.[1] ?? 0)
  if (startedAt === 0 || r.observed === 'running' || !sameReviewIdentity(r.tested, now.here)) return null
  return check({ ...r, command: asked(r.command), startedAt, change: now.change })
}
