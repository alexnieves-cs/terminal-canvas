/**
 * M1260. The panel's own channels. Kept out of `ipc-contract.ts` on purpose: that
 * is the app window's bridge, and this window must not have it. Imported by the
 * panel's preload and by main ONLY. If the app's preload imported it too, the build
 * would move it to a file both share, and a sandboxed preload cannot load a second file.
 */
export const PANEL = {
  /** Panel to main, once drawn: tell me where things stand. */
  HELLO: 'panel:hello',
  ASK: 'panel:ask',
  CLOSE: 'panel:close',
  /** Its height, as its content needs. */
  SIZE: 'panel:size',
  /** Main to panel. */
  STATE: 'panel:state',
  SHOWN: 'panel:shown',
  GONE: 'panel:gone',
  /** M1262. Talking: panel to main, and the words back. */
  VOICE: 'panel:voice',
  LISTEN: 'panel:listen',
  SOUND: 'panel:sound',
  DONE: 'panel:done',
  DROP: 'panel:drop',
  HEARD: 'panel:heard'
} as const
