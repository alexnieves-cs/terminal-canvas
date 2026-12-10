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
   as a first run.

   THE FLAG ALONE NEVER WIPES. A launch can carry RESET_DATA_FLAG without a
   person having said yes: a script, an alias, a launcher, a later relaunch
   that copies argv. So a yes in the dialog also leaves RESET_MARKER in
   userData, holding the time, and the next launch wipes only when the flag
   AND a fresh marker are both there. The marker is one-shot: it goes with
   the wipe, and a stale one is removed without wiping anything. */

/** The bundle id, `build/builder-config.cjs`'s appId (pinned by reset-data.paths.2). */
export const APP_ID = 'com.alexnieves.terminal-canvas'

/** The relaunch argument that asks the next launch to start clean. */
export const RESET_DATA_FLAG = '--tc-reset-data'

/** The one-shot proof the confirmed dialog leaves in userData. */
export const RESET_MARKER = '.tc-reset-requested'

/**
 * How old a marker may be and still count. A relaunch takes seconds; two
 * minutes covers a slow quit without letting a marker left by a crash
 * mid-quit turn a much later flagged launch into a wipe.
 */
export const RESET_MARKER_MAX_AGE_MS = 2 * 60_000

/** What the dialog writes into the marker: the time of the yes. */
export function resetMarkerText(now: number): string {
  return String(Math.round(now))
}

/**
 * What a launch does about a reset. `none`: no flag. `no-marker`: the flag
 * with no proof from the dialog. `stale`: a marker too old, from the future
 * (beyond a minute of clock change) or unreadable. Only `wipe` removes.
 */
export function resetDecision(argv: readonly string[], markerText: string | null, now: number): 'none' | 'no-marker' | 'stale' | 'wipe' {
  if (!argv.includes(RESET_DATA_FLAG)) return 'none'
  if (markerText === null) return 'no-marker'
  const t = /^\s*(\d{10,})\s*$/.exec(markerText)
  if (t === null) return 'stale'
  const at = Number(t[1])
  if (at > now + 60_000 || now - at > RESET_MARKER_MAX_AGE_MS) return 'stale'
  return 'wipe'
}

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
      'Every workspace and canvas, settings, saved credentials, agent transcripts, snapshots, pictures and task lanes are removed, and the app restarts as if newly installed. Uncommitted changes in a task lane are lost, though its branch stays in the repository. Running panels are stopped. This cannot be undone.',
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
