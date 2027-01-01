import type { RefObject } from 'react'

/**
 * M1408. Opening an agent waits for git, an install and a process, and a person
 * may open another workspace in that time. What is written after such a wait
 * goes to whichever workspace is open then: the agent turned up in the wrong
 * one, and its task was given to a second agent. So whoever waits takes one of
 * these first, and asks it after each wait.
 */
export function sameWorkspace(switches: RefObject<number>): () => boolean {
  const at = switches.current
  return () => switches.current === at
}

/** On a card that names its conversation before its folder is there, so that nobody takes the conversation for a closed one. */
export const FOLDER_COMING = 'its folder is being made. If nothing is happening, start it again'

/** The refusal. A room's runner tries again when its workspace is open again, and does not count this as a failure. */
export const ANOTHER_WORKSPACE = 'another workspace was opened while this was starting. Start it again where it belongs'
