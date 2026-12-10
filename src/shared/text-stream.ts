import type { TranscriptEvent } from './transcript'

/**
 * M771. The streamed-text half both app-server codecs share (ACP's
 * `agent_message_chunk` and Codex's `item/agentMessage/delta`): open one text
 * block on the first chunk, append every later one, and on the turn's end
 * close it and store it as ONE assistant turn. Each codec kept a 14-line copy;
 * the protocol halves around it differ and stay in their own files.
 */
export interface TextStream {
  open: boolean
  text: string
  messageId: string
}

/** One chunk. The first chunk of a turn opens the message and its block. */
export function appendText<S extends TextStream>(state: S, text: string, mintId: () => string): { events: TranscriptEvent[]; state: S } {
  const events: TranscriptEvent[] = []
  let next = state
  if (!next.open) {
    const messageId = mintId()
    next = { ...next, open: true, messageId, text: '' }
    events.push({ type: 'message-start', messageId }, { type: 'block-start', index: 0, block: { type: 'text', text: '' } })
  }
  events.push({ type: 'block-delta', index: 0, delta: 'text', text })
  return { events, state: { ...next, text: next.text + text } }
}

/** The accumulated text as one stored assistant turn; nothing when nothing accumulated. */
export function flushText<S extends TextStream>(state: S, stopReason: string | undefined): { events: TranscriptEvent[]; state: S } {
  if (!state.open) return { events: [], state }
  return {
    events: [
      { type: 'block-stop', index: 0 },
      { type: 'message-end', ...(stopReason === undefined ? {} : { stopReason }) },
      { type: 'assistant', messageId: state.messageId, blocks: [{ type: 'text', text: state.text }] }
    ],
    state: { ...state, open: false, text: '', messageId: '' }
  }
}
