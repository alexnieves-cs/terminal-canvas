import { sendRefusalSentence } from '@shared/agent-session'
import { isChatPanel, isTerminalPanel } from '@renderer/panels/panels'
import { getAgentState } from '@renderer/session/agent-state-store'
import type { OneEngine } from '../contract'

/** `sent`: it has it. `waiting`: it gets it after what it is doing, or when you hand it back. Anything else is why not. */
export type TellAnswer = 'sent' | 'waiting' | { refused: string }

/** M1121. Say something to one agent, without taking it over. */
export async function tellAgent(engine: Pick<OneEngine, 'panelsRef' | 'registry'>, panelId: string, text: string): Promise<TellAnswer> {
  const words = text.trim()
  if (words === '') return { refused: 'There is nothing to send.' }
  const panel = engine.panelsRef.current.find((p) => p.rect.id === panelId)
  if (panel === undefined) return { refused: 'This agent has no screen open.' }
  if (isChatPanel(panel)) {
    const answer = await window.canvas.agentSession.send(panelId, words, [])
    if (answer === 'sent') return 'sent'
    if (answer === 'queued') return 'waiting'
    return { refused: sendRefusalSentence(answer) ?? 'It could not be sent.' }
  }
  if (!isTerminalPanel(panel)) return { refused: 'This is not an agent.' }
  // An Enter would answer the question it is asking, with whatever is selected.
  if (engine.registry.asking(panelId) && getAgentState(panelId) === 'wants-you' && !engine.registry.get(panelId)?.held) return { refused: 'It is asking you something. Answer that first.' }
  const answer = engine.registry.tell(panelId, words)
  if (answer === 'half-typed') return { refused: 'There are words on its line that were never sent. Take over, and send or clear them first.' }
  return answer === 'not-running' ? { refused: 'It is not running.' } : answer
}
