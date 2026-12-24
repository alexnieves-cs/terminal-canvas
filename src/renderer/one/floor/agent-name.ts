import { BACKENDS, backendOf } from '@shared/agent-backends'
import type { AgentId } from '@shared/rooms'
import { isChatPanel, isTerminalPanel, type Panel } from '@renderer/panels/panels'
import { engineLabel, folderName } from '@renderer/sessions/sessions-model'

/**
 * M1272. WHAT AN AGENT IS CALLED IN THIS WINDOW, on every level. Its own name, or the panel's title; without either
 * the program and the folder, "Codex in shop", and "Codex in shop 2" for the next one there. The 7.x name is the folder
 * alone, which two agents at work in one repository share.
 */
export interface NamedFrom { panels: readonly Panel[]; teammates?: readonly { id: string; name: string }[] | null | undefined }

const plain = (panel: Panel): string | undefined => {
  if (!isChatPanel(panel) && !isTerminalPanel(panel)) return undefined
  const chat = isChatPanel(panel)
  // "codex (app server)" is how it is reached, not who it is.
  const word = chat ? BACKENDS[backendOf(panel.chat)].label.replace(/ \(.*\)$/, '') : engineLabel(panel.spec.agent, false)
  const program = word === 'shell' ? 'Terminal' : `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`
  // A conversation with no folder of its own runs in one named after its panel.
  const folder = chat && panel.chat.sandbox === true ? '' : folderName(chat ? panel.chat.cwd : panel.spec.cwd)
  return folder === '' ? program : `${program} in ${folder === '~' ? 'home' : folder}`
}

const own = ({ teammates }: NamedFrom, panel: Panel): string | undefined => {
  const mate = isChatPanel(panel) && panel.chat.teammateId !== undefined ? teammates?.find((t) => t.id === panel.chat.teammateId)?.name.trim() : undefined
  if (mate !== undefined && mate !== '') return mate
  return panel.title !== undefined && panel.title.trim() !== '' ? panel.title : undefined
}

/** M407's rule: a number once given is kept while the app runs, so closing the first does not rename the second. */
const NUMBERS = new Map<string, { name: string; n: number }>()

/** The name of whoever works in this panel, or undefined when it is gone or holds no agent. */
export function panelAgentName(from: NamedFrom, panelId: string): string | undefined {
  const panel = from.panels.find((p) => p.rect.id === panelId)
  if (panel === undefined) return undefined
  const named = own(from, panel) ?? plain(panel)
  if (named === undefined || own(from, panel) !== undefined) return named
  const alike = from.panels.filter((p) => plain(p) === named && own(from, p) === undefined).map((p) => p.rect.id)
  const kept = (id: string): number | undefined => { const at = NUMBERS.get(id); return at?.name === named ? at.n : undefined }
  for (const id of alike) {
    if (kept(id) !== undefined) continue
    const taken = new Set(alike.map(kept))
    let n = 1
    while (taken.has(n)) n++
    NUMBERS.set(id, { name: named, n })
  }
  const n = kept(panelId) ?? 1
  return n === 1 ? named : `${named} ${n}`
}

/** The same for a seat in a room: `t:` is a teammate, `p:` a panel. */
export function agentName(from: NamedFrom, agentId: AgentId, panelId?: string): string | undefined {
  if (agentId.startsWith('t:')) return from.teammates?.find((t) => t.id === agentId.slice(2))?.name
  return panelAgentName(from, panelId ?? agentId.slice(2))
}
