/* M884 (IN4's held row). "Reset app data…": what it removes, and what main's
   confirmation says. Pure, so verify:reset-data pins the list against the
   cask's `zap` and docs/guide/uninstall.md's step 3: the three are one list
   said three ways, and a fourth copy that drifted would remove less than the
   guide promises, or more.

   HOW THE RESET HAPPENS. Nothing is removed while the app runs: every store
   holds its file open and flushes it on quit, so a folder removed under it
   comes back half-written a second later. Main confirms, relaunches with
   RESET_DATA_FLAG and quits through the ordinary quit sequence; the next
   process removes these paths before createStores opens anything, and starts
   as a first run. */

/** The bundle id, `build/builder-config.cjs`'s appId (pinned by reset-data.paths.2). */
export const APP_ID = 'com.alexnieves.terminal-canvas'

/** The relaunch argument that asks the next launch to start clean. */
export const RESET_DATA_FLAG = '--tc-reset-data'

export interface ResetDataWhere {
  /** `app.getPath('userData')`. */
  userData: string
  /** `app.getPath('home')`. */
  home: string
  /**
   * A packaged build owns the per-bundle-id folders macOS keeps. An
   * unpackaged one runs as Electron's own bundle, so those names would be
   * the INSTALLED app's, and only its own userData is removed.
   */
  packaged: boolean
}

/**
 * The paths a reset removes. Each must sit under `~/Library/`: a userData
 * that is not there (an odd override, an empty answer) removes nothing
 * rather than something wider.
 */
export function resetDataPaths(w: ResetDataWhere): string[] {
  const home = w.home.replace(/\/+$/, '')
  if (home === '') return []
  const lib = `${home}/Library/`
  const own = w.userData.replace(/\/+$/, '')
  const out: string[] = []
  if (!w.packaged) return own !== '' && own !== home && own.split('/').length > 2 ? [own] : []
  if (own.startsWith(lib) && own.length > lib.length) out.push(own)
  out.push(
    `${lib}Caches/${APP_ID}`,
    `${lib}HTTPStorages/${APP_ID}`,
    `${lib}Preferences/${APP_ID}.plist`,
    `${lib}Saved Application State/${APP_ID}.savedState`
  )
  return out
}

export interface ResetDataDialog {
  type: 'warning'
  message: string
  detail: string
  buttons: [string, string]
  defaultId: 0
  cancelId: 0
}

/** Main's confirmation. It names what goes, where, and what stays, because a reset cannot be undone. */
export function resetDataDialog(w: ResetDataWhere): ResetDataDialog {
  const tilde = (p: string): string => (w.home !== '' && p.startsWith(`${w.home}/`) ? `~${p.slice(w.home.length)}` : p)
  const own = tilde(w.userData)
  return {
    type: 'warning',
    message: 'Reset all app data?',
    detail: [
      'Every workspace and canvas, settings, saved credentials, agent transcripts, snapshots, pictures and task lanes are removed, and the app restarts as if newly installed. Running panels are stopped. This cannot be undone.',
      `Removed: ${own}${w.packaged ? ' and the preferences, caches and saved window state macOS keeps for the app' : ''}.`,
      'Kept: your repositories and their branches, the agent CLIs and their own settings, and the Keychain item Terminal Canvas Safe Storage. The Uninstall page of the guide says how to remove those.'
    ].join('\n\n'),
    buttons: ['Cancel', 'Reset App Data'],
    // Cancel is the default, so Return dismisses rather than destroys.
    defaultId: 0,
    cancelId: 0
  }
}

/** The arguments the relaunched process gets: this one's, plus the flag once. */
export function relaunchArgs(argv: readonly string[]): string[] {
  return [...argv.filter((a) => a !== RESET_DATA_FLAG), RESET_DATA_FLAG]
}
