import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { PANEL } from '../shared/voice-channels'
import type { QuickBridge, QuickPanelState } from '../shared/voice'
import type { Heard } from '../shared/voice-speech'

/**
 * M1260. THE MENU BAR PANEL'S BRIDGE, whole. No terminal, no files, no settings,
 * no agents: a page in this window can do these things and nothing else.
 * `verify:one-voice` reads the list off the built file.
 */
function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, wrapped)
  return () => { ipcRenderer.removeListener(channel, wrapped) }
}

const bridge: QuickBridge = {
  hello: () => ipcRenderer.invoke(PANEL.HELLO),
  ask: (ask) => ipcRenderer.invoke(PANEL.ASK, ask),
  close: () => { ipcRenderer.send(PANEL.CLOSE) },
  size: (height) => { ipcRenderer.send(PANEL.SIZE, height) },
  onState: (listener) => subscribe<QuickPanelState>(PANEL.STATE, listener),
  onShown: (listener) => subscribe<void>(PANEL.SHOWN, () => listener()),
  onGone: (listener) => subscribe<void>(PANEL.GONE, () => listener()),
  voice: (act) => { ipcRenderer.send(PANEL.VOICE, act) },
  listen: (id) => ipcRenderer.invoke(PANEL.LISTEN, id),
  sound: (id, samples) => { ipcRenderer.send(PANEL.SOUND, id, samples) },
  done: (id) => { ipcRenderer.send(PANEL.DONE, id) },
  drop: (id) => { ipcRenderer.send(PANEL.DROP, id) },
  onHeard: (listener) => subscribe<Heard>(PANEL.HEARD, listener)
}
contextBridge.exposeInMainWorld('quick', bridge)
