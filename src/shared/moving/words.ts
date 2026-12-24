import type { PanelKind, Sort } from './things'

/**
 * M1300. WHY SOMETHING STAYS, in words the person reads beside its name. Every
 * one is about their thing and true of it, and none promises a later version.
 */
export const KIND_STAYS: Record<Exclude<PanelKind, 'chat' | 'work'>, string> = {
  terminal: 'It is a terminal with no agent the app knows, and a room holds agents',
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
  run: 'It is the record of a workflow that ran',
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
  done: 'You marked it done and no merge was recorded, so a room would have it built again',
  twice: 'Something else in this file has the same id',
  badId: 'Its id cannot be used in a room',
  cardOf: 'It is the card of a task that stays',
  cardGone: 'Its task is no longer on the board',
  idle: 'It has no work and no conversation in this workspace',
  tooMany: (max: number): string => `A workspace holds at most ${max} rooms`,
  seated: (mate: string, room: string): string => `${mate} has one conversation in a room, and it is another one, in ${room}`
} as const
