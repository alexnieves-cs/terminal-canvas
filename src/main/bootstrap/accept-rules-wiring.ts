import { realpathSync } from 'node:fs'
import { join, sep } from 'node:path'
import { createAcceptRules, type AcceptRuleDoors, type AcceptRulesDeps } from '../accept-rules'
import { createAcceptRulesStore } from '../accept-rules-store'
import { IPC_EVENTS } from '../../shared/ipc-contract'
import { backendOf } from '../../shared/agent-backends'
import type { Stores } from './stores'
import { liveContents, type MainState } from './context'

const real = (p: string): string => { try { return realpathSync.native(p) } catch { return p } }

/**
 * M961. The rules over main's real stores. `state.agents` and
 * `state.watchRunner` are read at use (context.ts's rule): both are made after
 * this. Neither being there yet reads as "no", never as "nothing is running".
 */
export function createAcceptRulesWiring(state: MainState, stores: Stores, userData: string, merge: AcceptRulesDeps['merge']): AcceptRuleDoors {
  const { reviewEngine, gitRunner, layoutStore, reviewCommit, laneCompany, agentTranscripts } = stores
  return createAcceptRules({
    book: createAcceptRulesStore({ file: join(userData, 'accept-rules.json'), onChanged: () => liveContents(state)?.send(IPC_EVENTS.RULES_CHANGED) }),
    run: gitRunner,
    commonRootOf: (p) => reviewEngine.commonRootOf(p),
    identityOf: (root, base) => reviewEngine.identityOf(root, base),
    commit: (req) => reviewCommit(req),
    merge,
    taskOf(itemId) {
      const snapshot = layoutStore.current()
      const item = snapshot.workspaces.flatMap((w) => w.workItems ?? []).find((i) => i.id === itemId)
      const lane = item?.worktreeId === undefined ? undefined : snapshot.worktrees.find((w) => w.id === item.worktreeId)
      return item === undefined || lane === undefined ? undefined : { item, lane: lane.path }
    },
    roomOf(itemId) {
      // Behind the switch here as well: with it off, nothing a window sends can land a room's work.
      if (layoutStore.getSetting('labs.oneZoom') !== true) return undefined
      return layoutStore.current().workspaces.flatMap((w) => w.rooms ?? []).find((r) => r.plan.some((p) => p.itemId === itemId))
    },
    turnsOf(panelId) {
      // Only Claude Code's stream is known to say everything the agent did. The other parsers drop calls they have no row for.
      const chats = layoutStore.current().workspaces.flatMap((w) => w.panels).filter((p) => p.id === panelId)
      if (chats.length === 0 || !chats.every((p) => p.kind === 'chat' && backendOf(p.chat) === 'claude')) return null
      const read = agentTranscripts.read(panelId)
      return read.unreadable === undefined && read.damaged === undefined ? read.turns : null
    },
    watchers() {
      const runner = state.watchRunner
      return (runner?.ids() ?? []).flatMap((id) => {
        const record = runner?.recordOf(id), run = runner?.stateOf(id)
        return record === undefined || run === undefined ? [] : [{ record, state: run }]
      })
    },
    occupied(lane, item, also) {
      if (state.agents === null) return 'the app is still starting'
      const own = new Set([item.panelId, ...(item.plan?.steps ?? []).map((s) => s.owner), ...also])
      for (const a of state.agents.list()) {
        const at = real(a.cwd)
        if ((at !== lane && !at.startsWith(lane + sep)) || a.status === 'disposed') continue
        if (!own.has(a.id)) return 'another agent worked in the same folder'
        if (a.pending.length > 0) return 'an agent is waiting for an answer'
        if (a.status === 'starting' || a.status === 'streaming' || a.queued > 0 || a.auto?.state === 'running') return 'an agent is still working in it'
      }
      const others = layoutStore.baselineIds().some((id) => { const b = layoutStore.baseline(id); return b !== undefined && !own.has(id) && real(b.root) === lane })
      if (others) return 'another agent or terminal is open in the same folder'
      // And the ones since closed, whose work is still in it.
      const ever = laneCompany.in(lane)
      if (ever === null) return 'the record of who worked in its folder could not be read'
      return ever.some((id) => !own.has(id)) ? 'another agent or terminal worked in the same folder' : null
    }
  })
}
