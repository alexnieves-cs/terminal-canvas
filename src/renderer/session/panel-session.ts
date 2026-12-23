import type { PanelId, PanelSpec, WorktreeOutcome } from '@shared/types'
import type { Tier } from '@renderer/canvas/lod'
import type { Held } from './hands'
import type { TerminalPicture } from '@renderer/terminal/picture'

/**
 * One panel's retained state. Created once, disposed once — never by tiering.
 *
 * The split between this and the React view is the point of M3: "this
 * component is unmounting" and "this panel is going away" were the same
 * statement in M1, and culling makes them different. Confusing them kills a
 * running agent silently.
 */

export type PanelStatus =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | {
      kind: 'running'
      pid: number
      /**
       * What main ACTUALLY spawned, not what the spec asked for. The spec's
       * command is optional and absent means "the login shell", which only
       * main can name — so for every default panel this is the only honest
       * label that exists anywhere in the renderer.
       *
       * It is deliberately NOT copied back into PanelSpec. Filling in the
       * absence would make this a fifth place M5a's absent-command rule can be
       * lost, and every command-less preset would start spawning a hardcoded
       * shell.
       */
      command: string
      cwd: string
      /** Attached to a session that was already running. See PtyCreateResult. */
      reattached: boolean
      /**
       * M37. The worktree main spawned this session in, or why it could not.
       * Absent when the panel never asked. Copied from PtyCreateResult with
       * the absent-stays-absent guard, like everything else in this arm.
       */
      worktree?: WorktreeOutcome
    }
  | { kind: 'exited'; code: number }
  | { kind: 'error'; message: string }

/** cols/rows are absent on purpose: they are not known until the panel is fitted. */
export type PanelSpecTemplate = Omit<PanelSpec, 'cols' | 'rows'>

/**
 * What a panel's terminal exposes to the rest of the renderer, expressed
 * without naming xterm. Keeping it xterm-free is what lets verify:registry
 * drive the whole session lifecycle against a fake under plain node; the real
 * implementation lives in terminal/session-factory.ts.
 *
 * It is NOT, however, only what the registry needs — it has grown a second
 * audience. The registry calls none of `locate`, `cellSize` or
 * `scrollPosition`: those exist for Canvas.tsx's `__m4a*` test hooks, so
 * verify:panels can read a terminal's buffer, cell metrics and scrollback
 * offset back out of the running app. Splitting the probe members into their
 * own interface is M4b's; until then, adding a member here means deciding
 * which of the two audiences it is for.
 */
/** M44. A partial of xterm's terminal options — what applyTerminalOptions fans out. */
export type TerminalOptions = Record<string, unknown>

export interface SessionHandle {
  readonly host: HTMLElement
  /** Open (first time only), take a WebGL context, fit. */
  attach(): void
  /** Drop the WebGL context and take the host out of the document. */
  detach(): void
  /** `drawn` runs once the text is in the buffer; xterm parses after this returns. */
  write(data: string, drawn?: () => void): void
  size(): { cols: number; rows: number }
  /** Re-fit to the host's current box, after the panel's rect changed. */
  refit(): void
  /** Last N non-empty buffer lines, for the card tier. */
  tail(lines: number): string[]
  /**
   * M112. The whole buffer as plain text: every ROW joined with the
   * previous one by `\r\n`, unless xterm's own `isWrapped` says that row
   * is a display continuation rather than a real new line, in which case
   * it is joined with nothing. `@xterm/addon-serialize` was tried and
   * dropped here — see session-factory.ts's own comment above `serialize()`
   * for why. `null` before a Terminal exists — a never-spawned card has no
   * buffer, and main's `off`/`empty` arms need to be able to tell "nothing
   * was sent" from "an empty string was".
   */
  serialize(): string | null
  /**
   * M1120. Fit the terminal once to a box of this size, out of sight, so a
   * process can start with a real grid while its panel is not on screen. The
   * box is the panel's own, so showing the panel later changes nothing.
   */
  measureIn(box: { width: number; height: number }): void
  /**
   * M1120. Show the one terminal in `slot`, somewhere other than its panel,
   * WITHOUT changing its grid: the letters are sized until the columns and
   * rows it already has fill the slot, so the process hears nothing. Call it
   * again when the slot changes size.
   */
  present(slot: HTMLElement): void
  /** M1120. Leave the slot: the panel's own letter size is back, and the host is out of the document. */
  withdraw(): void
  /** M1120. Off: the terminal ignores every key, and lets it through to the page around it. */
  setTypable(on: boolean): void
  /** M1120. While there is a gate, `paste` hands it the text and the terminal gets nothing. */
  gatePaste(gate: ((text: string) => void) | null): void
  /** M1120. Paste past the gate: what was waiting, or what the person pasted themselves. */
  pasteThrough(data: string, by: 'hand' | 'program'): void
  /** M1120. Has its program said that it reads a paste as one piece? If not, every line of one is sent on its own. */
  takesBlocks(): boolean
  /** M1121. The bottom of the screen with its colours, for a small picture. Null before there is a buffer. */
  picture(rows: number): TerminalPicture | null
  focus(): void
  /** `pasted` is true for text a paste put in, so it is never mistaken for a key somebody pressed. */
  onInput(listener: (data: string, pasted?: boolean) => void): void
  /** The current selection, or '' if there is none. Backs menu-driven Cmd+C. */
  getSelection(): string
  /** Backs menu-driven Cmd+V. Not a raw pty.write: see session-factory.ts. */
  paste(data: string): void
  /**
   * M44. Set xterm options on this session's terminal — the fan-out target of
   * registry.applyTerminalOptions. A partial merged into term.options; safe on
   * a terminal that has never been opened (the object outlives its host).
   */
  configure(options: TerminalOptions): void
  /**
   * M45. The options this session's terminal currently holds — the merged
   * result of every configure() so far, whether or not a Terminal exists yet.
   * Exists so a check can read which theme a DETACHED session's terminal
   * carries; nothing in production reads it.
   */
  options(): TerminalOptions
  /**
   * M52. Scroll the viewport to the previous (-1) or next (+1) prompt mark,
   * from the marks the shell emitted (OSC 133 A). False when there is none
   * that way — a panel with no shell integration has no marks at all.
   */
  jumpPrompt(direction: -1 | 1): boolean
  /**
   * M853 (WF3). Scroll the newest row holding `text` into view and select it.
   * False when the terminal has no buffer this run or no row holds the text.
   */
  revealLine(text: string): boolean
  /** M52. The lines between the last command's start and end marks, or null. */
  lastCommandOutput(): string | null
  /** Buffer position of the first occurrence of `word`, or null. */
  locate(word: string): { col: number; row: number } | null
  /** Cell metrics in CSS pixels — transform-blind, like xterm's own. */
  cellSize(): { width: number; height: number }
  /**
   * xterm's buffer.active.viewportY — the scrollback offset. Exists so a
   * check can assert an unfocused panel's terminal did NOT scroll when a
   * wheel over it was claimed by the camera (see useViewport's capture-phase
   * wheel guard). 0 for a session that has never been attached.
   */
  scrollPosition(): number
  dispose(): void
}

export interface SessionFactory {
  create(id: PanelId): SessionHandle
}

export interface PanelSession {
  id: PanelId
  spec: PanelSpecTemplate
  handle: SessionHandle
  status: PanelStatus
  tier: Tier
  spawned: boolean
  /**
   * The cols/rows last sent to the PTY, so a promotion that changes nothing
   * sends nothing. A SIGWINCH makes a full-screen agent TUI repaint, and a
   * panel that was carded and promoted back at the same size has nothing to
   * tell the process.
   */
  sentGrid: { cols: number; rows: number } | null
  lastFocusedAt: number
  /**
   * True for a panel restored from disk that has not been clicked this run.
   *
   * A restored panel is one the user asked for LAST run; spawning it because
   * the camera drifted over it is a decision the app would be making on their
   * behalf, and on a twelve-panel canvas that is twelve agent CLIs launched by
   * panning. lod.ts never promotes a dormant panel (dormancy outranks even
   * focus), and attachSlot refuses to spawn one, so both layers have to agree
   * before a process starts.
   *
   * M4c landed and deliberately did NOT make this that seam. Dormant and
   * reattachable stayed separate states: a panel whose tmux session survived
   * is restored NON-dormant by boot reconciliation (Canvas.tsx reconciles
   * against pty:list), and waking still means the same "spawn" call it always
   * did — which `new-session -A` turns into a reattach one process away,
   * without the registry ever learning the difference. Do not read this field
   * as though it carried reattachment state; it does not.
   */
  dormant: boolean
  /**
   * M508. The later of creation and the last time this session went on or
   * off screen (the tier crossing live). With lastFocusedAt, what "nobody has
   * looked at it" is measured from; a stamp that only focus advanced would
   * ration a panel someone has been READING for an hour without clicking.
   */
  seenAt: number
  /** M508. Its scrollback is trimmed to RATIONED_SCROLLBACK; restored on the way back to live. */
  rationed: boolean
  /** M1120. Its terminal is on another screen; the panel draws its card meanwhile and leaves the host alone. */
  lent: boolean
  /** M1120. How many times it was lent. The panel puts the terminal back when this changed, even if it never saw `lent`. */
  lentSeq: number
  /** M1120. Set while a person has taken it over. See session/hands.ts. */
  held: Held | null
  /** M1123. How often the person pasted here while it was only being watched. */
  refused: number
  /** M1120. Letters a person typed here and has not sent, whoever has it now. See `unsentAfter`. */
  unsent: number
}
