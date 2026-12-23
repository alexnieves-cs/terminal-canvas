import { IPC_EVENTS, type OneCommand } from '../../shared/ipc-contract'

/**
 * M1100. WHERE A MENU COMMAND GOES. The menu bar, the menu-bar item and a
 * clicked notification act on the canvas. With the One zoom window open the
 * canvas is under it, so the command would change something nobody can see.
 * It goes to the new window instead, by name, and that window acts or says why not.
 *
 * `edit:*` is not here: those go to what has the keyboard, in either window
 * (renderer/covered-edit.ts). Nor is what an agent or `tc open` starts: that is
 * work, and the canvas underneath is what runs it.
 */
export type OneSettings = { getSetting(id: string): unknown }

export function oneZoomOpen(settings: OneSettings): boolean {
  return settings.getSetting('labs.oneZoom') === true
}

/** What to send: the new window's command when it is open, else the canvas's own event as it always was. */
export function windowCommand(settings: OneSettings, one: OneCommand, channel: string, payload?: unknown): [channel: string, payload?: unknown] {
  if (oneZoomOpen(settings)) return [IPC_EVENTS.ONE_COMMAND, one]
  return payload === undefined ? [channel] : [channel, payload]
}
