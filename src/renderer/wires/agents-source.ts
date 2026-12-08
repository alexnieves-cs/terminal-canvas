/**
 * M703. The agents table, read live: one CommandSession per terminal and
 * chat panel (the Command page's own fallback when the board has not
 * listed a panel), carded by `commandCards` with the page's own reads, so a
 * row's kind, task and state are the words the Command page shows. Only the
 * fields the table carries are read; nothing here reads spend or tokens.
 */
import { commandCards, type CommandReads, type CommandSession } from '@renderer/command/command-model'
import { engineLabel, folderName } from '@renderer/sessions/sessions-model'
import { getAgentAsk, getAgentSince, getAgentState } from '@renderer/session/agent-state-store'
import { getLiveSession } from '@renderer/session/live-session-store'
import { isChatPanel, isTerminalPanel, type Panel } from '@renderer/panels/panels'
import { panelName } from '@renderer/palette/panel-name'
import { agentsTable, type AgentsRow } from './wire-sources'

export interface TaskTitle { panelId?: string; title: string }

/** The sessions the table reads: every terminal and chat on the canvas, with its task when exactly one work item names it. */
export function agentSessions(panels: readonly Panel[], items: readonly TaskTitle[]): CommandSession[] {
  const out: CommandSession[] = []
  for (const p of panels) {
    const id = p.rect.id
    const hits = items.filter((i) => i.panelId === id)
    const taskTitle = hits.length === 1 ? hits[0].title : null
    if (isTerminalPanel(p)) {
      const shell = p.spec.agent === undefined
      out.push({ id, kind: 'terminal', name: panelName(p), agent: engineLabel(p.spec.agent, shell), folder: folderName(p.spec.cwd), shell, taskId: null, taskTitle })
    } else if (isChatPanel(p)) {
      out.push({ id, kind: 'chat', name: panelName(p), agent: engineLabel(p.chat.backend ?? 'claude', false), folder: folderName(p.chat.cwd ?? ''), shell: false, taskId: null, taskTitle })
    }
  }
  return out
}

const firstSeen = new Map<string, number>()

/** The table now. `seen` is the page's fallback clock for a state nobody stamped. */
export function readAgentsTable(panels: readonly Panel[], items: readonly TaskTitle[], now = Date.now()): AgentsRow[] {
  const reads: CommandReads = {
    state: getAgentState,
    ask: getAgentAsk,
    since: getAgentSince,
    command: (id) => getLiveSession(id)?.currentCommand ?? '',
    incoming: () => [],
    seen: (key) => {
      const at = firstSeen.get(key)
      if (at !== undefined) return at
      firstSeen.set(key, now)
      return now
    }
  }
  const cards = commandCards({ sessions: agentSessions(panels, items), attention: [], approvals: [], reviews: [], reads })
  return agentsTable(cards, now)
}
