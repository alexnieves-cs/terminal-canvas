import { redactSecrets } from '../redact'
import type { PanelKind, Sort } from './things'

/**
 * M1300. WHY SOMETHING STAYS, in words the person reads beside its name. Every
 * one is about their thing and true of it, and none promises a later version.
 */
export const KIND_STAYS: Record<Exclude<PanelKind, 'chat' | 'work'>, string> = {
  terminal: 'It is yours, and nothing that it goes with becomes a room',
  note: 'A room has no place for something you wrote on the canvas',
  shape: 'A room has no place for a flowchart',
  image: 'A room has no place for a picture',
  file: 'A room has no place for an open file',
  browser: 'A room has no place for a page',
  workflow: 'A room has no place for a workflow',
  watcher: 'A room has no place for a command that runs by itself',
  review: 'A room shows changes in the proof of the task, not in a panel',
  github: 'A room has no place for the list of GitHub work',
  toolbox: 'A room has no place for a toolbox',
  memory: 'A room has no place for the memory of a repository',
  skill: 'A room has no place for a skill',
  kit: 'A room has no place for a kit',
  agents: 'The floor shows every agent instead'
}

export const SORT_STAYS: Record<Exclude<Sort, 'panel' | 'task' | 'teammate'>, string> = {
  receipt: 'It is the record of a conversation that was closed',
  link: 'It joins two panels on the canvas',
  connector: 'It joins two panels on the canvas',
  wire: 'It joins two panels on the canvas',
  group: 'It is a frame on the canvas',
  run: 'It is the record of agents that ran together',
  pin: 'It is pinned to a place on the canvas',
  bookmark: 'It is a place on the canvas',
  command: 'It starts a panel on the canvas, and every workspace has it',
  workflow: 'It runs on the canvas, and every workspace has it',
  prompt: 'Every workspace has it',
  routine: 'It goes on as it is, and every workspace has it',
  shelf: 'Every workspace has it',
  folder: 'It is a folder on your disk, and nothing in it is touched'
}

export const STAYS = {
  out: 'You left it out',
  roomOut: 'You left its room out',
  supervisor: 'It looks after the canvas in the current app',
  done: 'It is marked done and no merge was recorded, so a room would have it built again',
  twice: 'Something else in this file has the same id',
  badId: 'Its id cannot be used in a room',
  cardOf: 'It is the card of a task that stays',
  cardGone: 'Its task is no longer on the board',
  idle: 'It has no conversation and no task on this canvas',
  unknown: 'Nothing here says where it would go',
  notWith: 'Its conversations and tasks here do not bring it into a room',
  yoursFull: (max: number): string => `A room holds at most ${max} terminals of yours`,
  tooMany: (max: number): string => `A workspace holds at most ${max} rooms`,
  seated: (mate: string, room: string): string => `${mate} brings one conversation to a room, and another one is in ${room}`,
  noSeat: (mate: string, room: string): string => `${mate} works in ${room} without this conversation`,
  worked: (room: string): string => `It was worked on in ${room}, and only that room can plan it again`
} as const

/** Why a room holds what it holds. It is about the room and never about one thing in it, because things get there in different ways. */
export const TOGETHER = {
  group: (label: string): string => `Your group “${label}” on the canvas, and what goes with it`,
  run: (name: string): string => `Your run “${name}”, and what goes with it`,
  place: (path: string): string => `Work and conversations for ${path}`,
  own: 'You put these together',
  loose: 'It is not tied to one folder',
  added: 'You put some of it here'
} as const

/**
 * One line, with no secret in it. Scrubbed BEFORE the cut and until nothing
 * moves, as a room's own text is: a cut through a key leaves half a key that no
 * pattern knows, and what the plan shows has to be what the room will say.
 */
export function oneLine(text: string, max: number): string {
  let now = text
  for (let i = 0; i < 5; i += 1) {
    const one = redactSecrets(now).text.replace(/\s+/g, ' ').trim()
    const next = one.length <= max ? one : `${one.slice(0, max - 1).trimEnd()}…`
    if (next === now) break
    now = next
  }
  return now
}
