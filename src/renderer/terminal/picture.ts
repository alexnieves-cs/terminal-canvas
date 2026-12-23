import type { IBufferCell, ITheme, Terminal } from '@xterm/xterm'

/**
 * M1121. The bottom of a terminal's screen, as runs of one look each, so a
 * small screen can paint it on a 2D canvas. xterm keeps the parsed grid whether
 * or not the terminal is on screen, so this costs a read and never a second
 * terminal, a WebGL context or a resize.
 */
export interface PictureRun {
  /** The cell it starts at. A run is placed by its cell, so one wide letter never pushes the rest along. */
  col: number
  text: string
  /** Null is the theme's own. */
  fg: string | null
  bg: string | null
  bold: boolean
  dim: boolean
}
export interface TerminalPicture {
  cols: number
  /** Top to bottom, blank rows inside kept: they are the layout. */
  rows: PictureRun[][]
}

const SIXTEEN = [
  'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'
] as const
const STEPS = [0, 95, 135, 175, 215, 255]
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`

/** One of the 256 colours: the theme's sixteen, then the 6x6x6 cube, then the greys. */
export function paletteColor(index: number, theme: ITheme): string | null {
  if (index < 16) return theme[SIXTEEN[index] ?? 'white'] ?? null
  if (index < 232) {
    const n = index - 16
    const step = (v: number): number => STEPS[v % 6] ?? 0
    return hex((step(Math.floor(n / 36)) << 16) | (step(Math.floor(n / 6)) << 8) | step(n))
  }
  const grey = 8 + (index - 232) * 10
  return hex((grey << 16) | (grey << 8) | grey)
}

function lookOf(cell: IBufferCell, theme: ITheme): Omit<PictureRun, 'col' | 'text'> {
  let fg = cell.isFgDefault() ? null : cell.isFgRGB() ? hex(cell.getFgColor()) : paletteColor(cell.getFgColor(), theme)
  let bg = cell.isBgDefault() ? null : cell.isBgRGB() ? hex(cell.getBgColor()) : paletteColor(cell.getBgColor(), theme)
  if (cell.isInverse() !== 0) [fg, bg] = [bg ?? theme.background ?? null, fg ?? theme.foreground ?? null]
  return { fg, bg, bold: cell.isBold() !== 0, dim: cell.isDim() !== 0 }
}

/** The last `count` rows that hold anything. The same anchor as the card's `tail`. */
export function readPicture(term: Terminal, count: number): TerminalPicture {
  const buffer = term.buffer.active
  const theme = term.options.theme ?? {}
  let bottom = buffer.length - 1
  while (bottom >= 0 && (buffer.getLine(bottom)?.translateToString(true).trim() ?? '') === '') bottom -= 1
  const rows: PictureRun[][] = []
  let cell: IBufferCell | undefined
  for (let y = Math.max(0, bottom - count + 1); y <= bottom; y += 1) {
    const line = buffer.getLine(y)
    const runs: PictureRun[] = []
    let run: PictureRun | null = null
    for (let x = 0; line !== undefined && x < term.cols; x += 1) {
      cell = line.getCell(x, cell)
      if (cell === undefined) break
      const width = cell.getWidth()
      if (width === 0) continue // the second half of a wide letter
      const look = lookOf(cell, theme)
      const text = cell.isInvisible() !== 0 ? ' ' : cell.getChars() || ' '
      if (run === null || run.fg !== look.fg || run.bg !== look.bg || run.bold !== look.bold || run.dim !== look.dim) {
        run = { col: x, text: '', ...look }
        runs.push(run)
      }
      run.text += text
      // Whatever follows a wide letter starts its own run, at its own cell.
      if (width > 1) run = null
    }
    rows.push(runs.filter((r) => r.bg !== null || r.text.trim() !== ''))
  }
  return { cols: term.cols, rows }
}
