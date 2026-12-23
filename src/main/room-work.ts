import { handoverState, type AgentRequest, type HandoverEvent, type Room } from '../shared/rooms'
import type { TranscriptTurn } from '../shared/transcript'
import type { PersistedWorkItem } from '../shared/work-items'

/**
 * M1140. What a room's rule has to know about how a piece of work was made,
 * read from main's own records: who was given it, and everything those agents
 * asked for or ran. Both lists err towards "nobody knows", which is asked about.
 */

/** Its own agents, by panel. EVERY event counts, one taken back included: the agent was in the folder all the same. */
export function roomCompany(events: readonly HandoverEvent[]): string[] {
  return [...new Set(events.flatMap((e) => panelsOf(e) ?? []))]
}

/** The panels an event was made from; null when an agent made it and no panel says where. */
function panelsOf(e: HandoverEvent): string[] | null {
  if (!('agent' in e) || e.agent === undefined) return []
  const named = [...(e.agent.startsWith('p:') ? [e.agent.slice(2)] : []), ...('panelId' in e && e.panelId !== undefined ? [e.panelId] : [])]
  return named.length === 0 ? null : named
}

/** It hands work to an agent of its own, whose commands are not all in this record. */
const HELPERS = new Set(['task', 'agent', 'workflow', 'subagent', 'spawn_agent'])

/** Every agent has its own spelling of these. */
const SHELLS = new Set(['bash', 'shell', 'execute', 'exec_command', 'run_terminal_cmd', 'powershell'])

/** The same, started from a shell. What that agent then ran is in no record here. The usual spellings only: a script can start one and nothing here would know. Every part has a limit: this runs in the main process, over whole files written through a shell. */
const STARTS_AGENT = /(?:^|[;&|(!\n"'`][ \t]*|\b(?:npx|bunx|pnpx|dlx|exec|env|nohup|nice|command|time|timeout|xargs|sudo|then|do|else)[ \t]+(?:(?:-\S{1,200}|\d{1,9}[smh]?|\w{1,80}=\S{0,200})[ \t]+){0,20})(?:\w{1,80}=\S{0,200}[ \t]+){0,20}(?:\S{0,200}\/)?(?:codex|claude|gemini|opencode|copilot|cursor-agent|aider|amp|@anthropic-ai\/claude-code|@openai\/codex|@google\/gemini-cli)(?:@\S{1,40})?(?=[\s"'`;)<>|&]|$)/
const starts = (name: string, input: Record<string, unknown>): boolean => SHELLS.has(name.toLowerCase()) && [input.command, input.cmd].some((c) => STARTS_AGENT.test(Array.isArray(c) ? c.map(String).join(' ') : typeof c === 'string' ? c.trim() : ''))

/** A shell whose record does not say what it ran, which would read as harmless. Other calls may have nothing to say: asking for the task list takes no argument. */
const blank = (name: string, input: Record<string, unknown>): boolean => SHELLS.has(name.toLowerCase())
  && ![input.command, input.cmd].some((c) => (typeof c === 'string' && c.trim() !== '') || (Array.isArray(c) && c.length > 0))

/** Everything the agents on this work ran, over their whole conversations; null when any part of it was not recorded. */
export function roomRequests(events: readonly HandoverEvent[], item: Pick<PersistedWorkItem, 'panelId' | 'plan'>, turnsOf: (panelId: string) => readonly TranscriptTurn[] | null): AgentRequest[] | null {
  const panels = new Set([...(item.panelId === undefined ? [] : [item.panelId]), ...(item.plan?.steps ?? []).flatMap((s) => (s.owner === undefined ? [] : [s.owner]))])
  for (const e of events) {
    const at = panelsOf(e)
    // An edit nobody was seen making is one nobody can speak for.
    if (at === null || (e.kind === 'changed' && e.agent === undefined && e.by === undefined)) return null
    for (const p of at) panels.add(p)
  }
  if (panels.size === 0) return null
  const out: AgentRequest[] = []
  for (const p of panels) {
    const turns = turnsOf(p)
    // A terminal records nothing, and so does a conversation that was closed.
    if (turns === null || turns.length === 0) return null
    for (const b of turns.flatMap((t) => t.blocks)) {
      if (b.type === 'unknown' || (b.type === 'tool_use' && (HELPERS.has(b.name.toLowerCase()) || blank(b.name, b.input) || starts(b.name, b.input)))) return null
      if (b.type === 'tool_use') out.push({ tool: b.name, input: b.input })
    }
  }
  return out
}

/** It is at its last step: built, tried, read, and waiting for an answer. */
export const deciding = (room: Room, itemId: string): boolean => handoverState(room.handovers.find((h) => h.itemId === itemId)).stage === 'deciding'
