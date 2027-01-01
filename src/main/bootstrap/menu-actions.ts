import { app, dialog } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tcPathDialog } from '../../shared/tc-path'
import { installTcOnPath, planTcOnPath } from '../tc-path-install'
import { RESET_MARKER, relaunchArgs, resetDataDialog, resetMarkerText } from '../../shared/reset-data'
import { buildAppMenu } from '../menu'
import { requestCanvasCounts, requestFromRenderer } from '../ipc'
import { allPresets, presetFromCapture, pushDefaultPreset, resolveAvailability, templateOf, unreviewedPresetReason } from '../presets'
import { IPC_EVENTS, type CapturedPanel, type OneCommand } from '../../shared/ipc-contract'
import type { Stores } from './stores'
import type { MainState } from './context'
import { oneZoomOpen, windowCommand } from './one-window'

/**
 * The application menu and the four acts reachable only from it.
 *
 * These are mutually recursive by nature — the menu is rebuilt by the acts it
 * launches — so they are made together in one closure rather than exported as
 * free functions taking each other. `rebuildMenu` in particular is passed to
 * `registerIpcHandlers` as its own positional collaborator, so it must be one
 * stable reference for the life of the process, not a fresh arrow per call.
 */
export interface MenuActions {
  rebuildMenu(): void
  /** The three things every preset change has to do. */
  afterPresetChange(): void
  onSpawnPreset(id: string): string | null
  confirmReset(): Promise<void>
  /** M884. Reset app data: main's dialog, then a relaunch that starts clean. */
  confirmResetData(): Promise<void>
  /** M852 (WF1). tc on the PATH: main's dialog, then one appended line. */
  confirmTcOnPath(): Promise<void>
}

export function createMenuActions(
  state: MainState,
  stores: Stores,
  which: (command: string) => string | null
): MenuActions {
  const { layoutStore, layoutSnapshots } = stores

  /**
   * Reset is the only action in the app Cmd+Z cannot take back, which is exactly
   * why it is the only one that asks. The message NAMES what is about to be lost
   * — a generic "Are you sure?" trains people to click through the one that
   * mattered, and closing seven idle panels is not the same act as closing seven
   * running agents.
   */
  const confirmReset = async (): Promise<void> => {
    const window = state.window
    if (!window) return
    const { panels, running } = await requestCanvasCounts(window.webContents)
    const detail =
      running > 0
        ? `${panels} panel${panels === 1 ? '' : 's'} will be closed, including ${running} running process${running === 1 ? '' : 'es'}. This cannot be undone.`
        : `${panels} panel${panels === 1 ? '' : 's'} will be closed. This cannot be undone.`
    // M93. Reset stays final, and the dialog says where the past is kept.
    const kept = layoutSnapshots.list().length
    const detailWithHistory = kept > 0 ? `${detail} ${kept} snapshot${kept === 1 ? '' : 's'} of earlier saves exist; restore one from the Workspaces pane.` : detail

    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      message: 'Reset this canvas?',
      detail: detailWithHistory,
      buttons: ['Cancel', 'Reset Canvas'],
      // Cancel is the default, so Return dismisses rather than destroys.
      defaultId: 0,
      cancelId: 0
    })
    if (response !== 1) return

    layoutStore.reset()
    layoutStore.flushSync()
    window.webContents.send(IPC_EVENTS.CANVAS_RESET)
  }

  /**
   * M884 (IN4). Reset app data. The dialog names what goes and what stays
   * (shared/reset-data.ts, the same list the uninstall guide and the cask's
   * zap give). NOTHING IS REMOVED HERE: every store holds its file and flushes
   * it on quit, so a folder removed under a running app comes back half
   * written. A yes relaunches with RESET_DATA_FLAG and quits through the
   * ordinary sequence; the next process removes the paths before createStores
   * opens a file (main/index.ts, wipeAppDataIfAsked).
   */
  const confirmResetData = async (): Promise<void> => {
    const window = state.window
    if (!window) return
    const where = { userData: app.getPath('userData'), home: app.getPath('home'), packaged: app.isPackaged }
    const { response } = await dialog.showMessageBox(window, resetDataDialog(where))
    if (response !== 1) return
    // The proof of this yes. The relaunch's flag alone never wipes (a script
    // or a copied argv can carry it); the next launch needs this fresh marker too.
    // If it cannot be written, nothing would be removed, so do not restart into that.
    try {
      writeFileSync(join(where.userData, RESET_MARKER), resetMarkerText(Date.now()))
    } catch (error) {
      console.warn('[reset] could not write the confirmation marker; app data left as it is', error)
      return
    }
    // Agents end with the app here even when they would be kept on a quit:
    // the records that would reattach them are about to be removed, so a kept
    // session would run on with nothing that knows it is there.
    layoutStore.setPreference('session.keepOnQuit', false)
    app.relaunch({ args: relaunchArgs(process.argv.slice(1)) })
    app.quit()
  }

  /**
   * M852 (WF1). The dialog shows the exact line and the profile it goes in,
   * and only a yes writes it. SHELL is read from the login env at use (rule
   * 1): a GUI launch's own env may not have it.
   */
  const confirmTcOnPath = async (): Promise<void> => {
    const window = state.window
    const home = app.getPath('home')
    const where = { home, shell: state.loginEnv['SHELL'] ?? process.env['SHELL'], binDir: stores.launcherDir }
    const plan = planTcOnPath(where)
    const ask = tcPathDialog(plan, home)
    const { response } = window ? await dialog.showMessageBox(window, ask) : await dialog.showMessageBox(ask)
    if (plan.kind !== 'add' || response !== 1) return
    const done = installTcOnPath(where)
    if (done.kind === 'refused') console.warn(`[tc-path] ${done.reason}`)
  }

  /**
   * Spawn from a preset, by id. NAMED rather than inlined into the menu's
   * options, because the palette picks presets too (PRESET_SPAWN_BY_ID) and the
   * two picks have to be the identical code — a second copy is a second place
   * for "which preset does this id mean" to answer differently.
   */
  const onSpawnPreset = (id: string): string | null => {
    const user = layoutStore.presets()
    const found = allPresets(user).find((p) => p.id === id)
    if (!found) {
      // Never substitute a different preset: spawning the wrong program in
      // the wrong directory is worse than spawning nothing.
      console.warn(`[presets] a pick named ${id}, which no longer exists`)
      return 'that preset no longer exists'
    }
    // M253. A pack's preset is a stranger's command until a person reads it.
    const unread = unreviewedPresetReason(found)
    if (unread !== null) return unread
    state.window?.webContents.send(IPC_EVENTS.PRESET_SPAWN, templateOf(found))
    return null
  }

  const savePresetFromFocusedPanel = async (): Promise<void> => {
    const wc = state.window?.webContents
    // A windowless app with a live menu bar is ORDINARY on darwin, not a
    // can't-happen: window-all-closed deliberately does not quit there, so
    // Cmd+W leaves this menu item clickable with nobody to ask. Returning
    // silently is the same posture confirmReset takes above — there is no
    // panel to save and no window to put a dialog over, so the only honest
    // answer is to do nothing.
    if (!wc) return
    const captured = await requestFromRenderer<CapturedPanel | null>(
      wc,
      IPC_EVENTS.PRESET_CAPTURE,
      null
    )
    if (!captured) {
      // Loud, not silent: a menu item that does nothing is indistinguishable
      // from a broken one.
      await dialog.showMessageBox({
        type: 'info',
        message: 'Focus a panel first',
        detail: 'Click into the panel you want to save, then try again.'
      })
      return
    }
    const preset = presetFromCapture(layoutStore.presets(), captured)
    layoutStore.addPreset(preset)
    rebuildMenu()
  }

  // M1100. A row that acts on the canvas sends through here, never straight to
  // the window (verify:one-floor-keys menu.1).
  const send = (one: OneCommand, channel: string, payload?: unknown): void => {
    state.window?.webContents.send(...windowCommand(layoutStore, one, channel, payload))
  }
  // And one that is more than a send does not begin: a dialog that asks about a
  // canvas nobody can see, and then does nothing, is worse than a sentence.
  const unlessOne = (one: OneCommand, act: () => void): void => {
    if (oneZoomOpen(layoutStore)) send(one, '')
    else act()
  }

  function rebuildMenu(): void {
    buildAppMenu({
      settingValue: (id) => layoutStore.getSetting(id),
      onToggleSetting: (id, value) => {
        layoutStore.setPreference(id, value)
        // M45. The menu is main's, so the renderer never sees this write
        // unless told — and a theme radio that applies on the next Cmd+K is
        // a picker that appears to do nothing.
        state.window?.webContents.send(IPC_EVENTS.SETTINGS_CHANGED, id)
        // M1407. On a Mac the menu is there with no window, or with one that is hidden while it works: choosing either opens it.
        if (id !== 'labs.oneZoom') return
        if (state.window === null || state.window.isDestroyed()) app.emit('activate')
        else { if (state.window.isMinimized()) state.window.restore(); if (!state.window.isVisible()) state.window.show() }
      },
      onReset: () => {
        unlessOne({ kind: 'reset' }, () => { void confirmReset() })
      },
      onTcOnPath: () => {
        void confirmTcOnPath()
      },
      presets: resolveAvailability(allPresets(layoutStore.presets()), which),
      onSpawnPreset: (id) => { unlessOne({ kind: 'spawn-saved' }, () => { onSpawnPreset(id) }) },
      // M65. The sheet is the renderer's; the menu only asks for it.
      onOpenSheet: () => { send({ kind: 'new-panel' }, IPC_EVENTS.SPAWN_OPEN_SHEET) },
      // Same channel, with the sheet named: a second channel for "open the
      // other sheet" would be a contract row for one string.
      onNewTask: () => { send({ kind: 'new-task' }, IPC_EVENTS.SPAWN_OPEN_SHEET, 'task') },
      onTidy: () => { send({ kind: 'tidy' }, IPC_EVENTS.CANVAS_TIDY) },
      onFeedback: () => { send({ kind: 'feedback' }, IPC_EVENTS.CANVAS_FEEDBACK) },
      onFlip: () => { send({ kind: 'flip' }, IPC_EVENTS.CANVAS_FLIP) },
      onSavePreset: () => {
        unlessOne({ kind: 'save-command' }, () => { void savePresetFromFocusedPanel() })
      }
    })
  }

  /**
   * The three things every preset change has to do. Deleting the default one
   * changes what Cmd+N spawns, and the renderer only learns that from a
   * PRESET_DEFAULT push — without it the old template stays in defaultTemplateRef
   * and Cmd+N keeps spawning a preset the user just deleted.
   */
  const afterPresetChange = (): void => {
    rebuildMenu()
    if (state.window) pushDefaultPreset(state.window.webContents, layoutStore)
  }

  return { rebuildMenu, afterPresetChange, onSpawnPreset, confirmReset, confirmResetData, confirmTcOnPath }
}
