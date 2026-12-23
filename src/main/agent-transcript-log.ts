import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { contextTokens } from '@shared/agent-session'
import type { TokenTotals } from '@shared/cost'
import type { TranscriptTurn } from '@shared/transcript'
import { isRecord } from '../shared/guards'
import { fsyncPath, writeFileAtomic } from './atomic-file'
import type { SealCrypto } from './data-key'

/**
 * M73. The durable transcript of a chat panel: one append-only file per
 * PANEL id under `userData/agent-transcripts/`, written by main from the
 * agent-session manager's events, read by the renderer at restore so a chat
 * panel renders yesterday's turns before any process exists.
 *
 * Two facts shape it:
 *
 * - It is an APPEND STREAM, the scrollback log's shape and deliberately not
 *   `layout-store.ts`'s temp-and-rename: a transcript grows for the life of
 *   a panel and rewriting the whole file per turn is quadratic in
 *   conversation length on the main thread.
 * - A turn is written WHOLE each time it changes. The CLI emits an assistant
 *   message once per content block, so the manager re-emits the merged turn;
 *   appending the new turn line and letting the reader keep the LAST line per
 *   turn id is what makes the file correct without ever seeking in it.
 *
 * The reader is a parser of a file this app wrote and a previous version may
 * have written differently, so parseLayout's rule applies: a malformed line —
 * a torn tail from a crash mid-append, a garbage line — costs itself and
 * nothing else. The CLI's own transcript under `~/.claude/projects` is a
 * different file with a different job: it is what `--resume` reads, and this
 * app never renders from it here (M74 does, for a terminal's session).
 */

export interface AgentTranscriptMeta {
  usage: TokenTotals
  costUsd?: number
  /**
   * M354. The panel's spend CARRIED across every process it ran (M350's
   * `priorUsd + procUsd`), not `costUsd`, which is one process's figure. The
   * runtime's result path is its only writer: an imported conversation's
   * meta has none, so spend made outside this app never counts against a
   * cap here.
   */
  spentUsd?: number
  turns: number
}

export interface AgentTranscriptRead {
  turns: TranscriptTurn[]
  meta?: AgentTranscriptMeta
  /**
   * M382. Sealed lines this machine could not open — written under a key its
   * keychain no longer holds (another Mac's, a reset keychain). Absent when
   * none: a transcript that lost lines says so, never reads as shorter.
   */
  unreadable?: number
  /** M1140. Lines that opened and are not one this app writes: cut off by a crash, or damaged. Absent when none. What they said is lost, so whoever judges by this record must not read it as whole. */
  damaged?: number
}

/**
 * M382. The line cipher: the credential store's shape, and in production the
 * same keyring (M805, `data-key.ts`): the data key the keychain wraps, sealing
 * synchronously. `aad` binds a line to its file and position, so a sealed line
 * copied into another transcript, or moved within its own, does not open.
 * Called LAZILY: the keyring unlocks after ready, and the log is built at
 * module scope.
 */
export type TranscriptCrypto = SealCrypto

/** A sealed line's prefix; the version is in it so a second cipher can be told from the first. */
export const SEALED_PREFIX = 'enc2:'

/**
 * M805. A line sealed by M382's cipher, the keychain's own `encryptString`.
 * Only safeStorage's ASYNC decrypt still opens it, so `migrateLegacy` moves
 * such lines once after ready; a sync read counts one it meets as unreadable.
 */
export const LEGACY_PREFIX = 'enc1:'

/**
 * A line's associated data: its file's NAME (so a moved data folder still
 * opens) and its position among the file's non-blank lines, which is the
 * numbering `read` walks. LOAD-BEARING for any future rewriter (a trim, a
 * compaction, a hand-edit tool): removing or inserting a line shifts every
 * later position, so a rewrite must open each line at its old position and
 * seal it again at its new one, as `migrateFile` does.
 */
export const transcriptAad = (file: string, ordinal: number): string => `transcript:${basename(file)}:${ordinal}`

export interface TranscriptMigration {
  /** Files rewritten with every line under the data key that could be moved. */
  files: number
  /** Lines moved from enc1 (or sealed from plaintext). */
  lines: number
  /** enc1 lines the keychain could not open: kept exactly as they were. */
  kept: number
  /** Files left untouched because they changed during the move, or the rewrite did not prove; the next launch tries again. */
  deferred: number
}

export interface AgentTranscriptLog {
  appendTurn(panelId: string, turn: TranscriptTurn): void
  appendMeta(panelId: string, meta: AgentTranscriptMeta): void
  /**
   * M322. A tombstone: the turn is gone from every later read. A turn
   * appended again under the same id after it takes a NEW position (the end)
   * — which is how a queued message moves to where it was delivered.
   */
  removeTurn(panelId: string, turnId: string): void
  read(panelId: string): AgentTranscriptRead
  drop(panelId: string): void
  /**
   * M805. Moves every enc1 line (and seals any plaintext one) under the data
   * key, file by file, once after ready. `open` is safeStorage's async
   * decrypt. A file is replaced only by a rewrite read back and proven line
   * by line, and only if nothing was appended to it while its lines were
   * being opened; a line the keychain cannot open stays as it is.
   */
  migrateLegacy(open: (blob: Buffer) => Promise<string>): Promise<TranscriptMigration>
  /** M805. Whether any transcript holds a line under a data key (`enc2:`): a lost key file must not be replaced over it. */
  hasSealed(): boolean
}

/**
 * M354. The meter a relaunched chat starts from: the spend the last result
 * carried, and the context of the last assistant message that reported usage
 * (each message's usage is the conversation's size at that call, M350).
 * `costUsd` is never read here: it is one process's figure, and an import
 * writes it for spend made outside this app. A figure never measured is
 * absent, never 0.
 */
export function carriedMeter(read: AgentTranscriptRead): { spentUsd?: number; context?: number } {
  let context: number | undefined
  for (let i = read.turns.length - 1; i >= 0 && context === undefined; i--) {
    const turn = read.turns[i]
    if (turn.role === 'assistant' && turn.usage !== undefined) context = contextTokens(turn.usage)
  }
  return { ...(read.meta?.spentUsd === undefined ? {} : { spentUsd: read.meta.spentUsd }), ...(context === undefined ? {} : { context }) }
}

function num(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0
}

/** Panel ids are renderer-minted short tokens; anything else is refused into a safe name. */
function fileFor(dir: string, panelId: string): string {
  return join(dir, `${panelId.replace(/[^A-Za-z0-9_-]/g, '_')}.jsonl`)
}

/**
 * M382. THE REPLAY RECORD, ENCRYPTED AT REST. A transcript holds every file
 * an agent wrote and every command it ran — a node's whole replay (M381) — so
 * with a cipher each line is sealed on its way to disk under the keychain's
 * key (`enc1:` + base64). Per LINE, so the file stays an append stream (the
 * header's first fact). A file with plaintext lines from before is SEALED
 * WHOLE on this session's first write to it — rewritten through a temp file
 * and a rename, once — so "encrypted at rest" is not "encrypted from now on".
 * Reading takes both: a plaintext line is a line this app wrote earlier, and
 * a sealed line this keychain cannot open is counted (`unreadable`), never
 * silently dropped. With no cipher (a harness) or none available, lines are
 * written plain exactly as before.
 */
export function createAgentTranscriptLog(deps: { dir: string; crypto?: TranscriptCrypto }): AgentTranscriptLog {
  const sealedThisSession = new Set<string>()
  // M805. The next line's position, per file, learned from the file on this
  // session's first append to it and counted up from there.
  const nextOrdinal = new Map<string, number>()
  const cipherOn = (): boolean => {
    try { return deps.crypto?.available() === true } catch { return false }
  }
  const seal = (file: string, ordinal: number, line: string): string =>
    SEALED_PREFIX + (deps.crypto as TranscriptCrypto).encrypt(line, transcriptAad(file, ordinal)).toString('base64')
  const ensureDir = (): void => {
    try {
      mkdirSync(deps.dir, { recursive: true })
    } catch {
      // The append below reports the real failure.
    }
  }
  const nonBlank = (text: string): string[] => text.split('\n').filter((l) => l.trim() !== '')
  /**
   * Rewrite a file's plaintext lines sealed, once per file per session. Each
   * keeps its position, so its ordinal is its index here, as `read` counts.
   */
  const sealExisting = (file: string): void => {
    if (sealedThisSession.has(file)) return
    sealedThisSession.add(file)
    let text: string
    try { text = readFileSync(file, 'utf8') } catch { return }
    const lines = nonBlank(text)
    if (!lines.some((l) => !l.startsWith(SEALED_PREFIX) && !l.startsWith(LEGACY_PREFIX))) return
    try {
      writeFileAtomic(file, lines.map((l, i) => (l.startsWith(SEALED_PREFIX) || l.startsWith(LEGACY_PREFIX) ? l : seal(file, i, l))).join('\n') + '\n')
    } catch (error) {
      console.warn('[agent-transcript] could not seal an older transcript', error)
    }
  }
  /**
   * The position the next line takes. Learned once per file per session; a
   * file whose last line has no newline (a write cut off by a crash) gets one
   * first, so the cut line stays its own line and every later one keeps the
   * position `read` will give it.
   */
  const claimOrdinal = (file: string): { ordinal: number; lead: string } => {
    const known = nextOrdinal.get(file)
    if (known !== undefined) {
      nextOrdinal.set(file, known + 1)
      return { ordinal: known, lead: '' }
    }
    // Only a file that does not exist starts at 0. Any other failed read
    // (EMFILE, EACCES, EIO) throws, so append's catch writes nothing and
    // forgets the position, rather than number every later line from 0.
    let text = ''
    try {
      text = readFileSync(file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error
      text = ''
    }
    const ordinal = nonBlank(text).length
    nextOrdinal.set(file, ordinal + 1)
    return { ordinal, lead: text !== '' && !text.endsWith('\n') ? '\n' : '' }
  }
  const append = (panelId: string, line: string): void => {
    ensureDir()
    const file = fileFor(deps.dir, panelId)
    try {
      if (cipherOn()) {
        sealExisting(file)
        const { ordinal, lead } = claimOrdinal(file)
        appendFileSync(file, lead + seal(file, ordinal, line) + '\n')
      } else {
        // A plain line needs no position to open, so a failed read never
        // costs it: it is written, and the position is learned again later.
        let lead = ''
        try { lead = claimOrdinal(file).lead } catch { nextOrdinal.delete(file) }
        appendFileSync(file, lead + line + '\n')
      }
    } catch (error) {
      // The position was claimed but nothing landed: learn it again next time.
      nextOrdinal.delete(file)
      console.warn(`[agent-transcript] could not append for ${panelId}`, error)
    }
  }
  /** A line as JSON text: a plaintext line as it is, a sealed one opened, or null when it cannot be. */
  const open = (file: string, ordinal: number, line: string): string | null => {
    if (line.startsWith(LEGACY_PREFIX)) return null
    if (!line.startsWith(SEALED_PREFIX)) return line
    if (deps.crypto === undefined) return null
    try { return deps.crypto.decrypt(Buffer.from(line.slice(SEALED_PREFIX.length), 'base64'), transcriptAad(file, ordinal)) } catch { return null }
  }
  const migrateFile = async (file: string, openLegacy: (blob: Buffer) => Promise<string>, out: TranscriptMigration): Promise<void> => {
    let text: string
    try { text = readFileSync(file, 'utf8') } catch { return }
    const lines = nonBlank(text)
    if (!lines.some((l) => !l.startsWith(SEALED_PREFIX))) return
    const next: string[] = []
    const expect: Array<string | null> = []
    let moved = 0
    let kept = 0
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      if (l.startsWith(SEALED_PREFIX)) { next.push(l); expect.push(null); continue }
      let plain: string
      if (l.startsWith(LEGACY_PREFIX)) {
        try {
          plain = await openLegacy(Buffer.from(l.slice(LEGACY_PREFIX.length), 'base64'))
        } catch {
          next.push(l); expect.push(null); kept++
          continue
        }
      } else {
        plain = l
      }
      try {
        next.push(seal(file, i, plain)); expect.push(plain); moved++
      } catch {
        // The keyring locked under us: this file waits for the next launch.
        out.deferred++
        out.kept += kept
        return
      }
    }
    if (moved === 0) { out.kept += kept; return }
    // Beside the old file first; the old file is untouched until the very end.
    const tmp = `${file}.enc2.tmp`
    try {
      writeFileSync(tmp, next.join('\n') + '\n', { mode: 0o600 })
      fsyncPath(tmp)
      const back = nonBlank(readFileSync(tmp, 'utf8'))
      const proven = back.length === next.length && back.every((l, i) => {
        const want = expect[i]
        if (want === null) return l === next[i]
        return open(file, i, l) === want
      })
      // No await between this read and the rename: an append landing while
      // the lines above were being opened shows here, and the file waits for
      // the next launch rather than losing that line.
      let now: string | null = null
      try { now = readFileSync(file, 'utf8') } catch { now = null }
      if (!proven || now !== text) {
        rmSync(tmp, { force: true })
        out.deferred++
        out.kept += kept
        return
      }
      renameSync(tmp, file)
      fsyncPath(dirname(file))
    } catch (error) {
      try { rmSync(tmp, { force: true }) } catch { /* nothing was created */ }
      out.deferred++
      console.warn('[agent-transcript] could not move an older transcript to the new key', error)
      return
    }
    nextOrdinal.delete(file)
    sealedThisSession.add(file)
    out.files++
    out.lines += moved
    out.kept += kept
  }
  return {
    appendTurn(panelId, turn) {
      append(panelId, JSON.stringify({ t: 'turn', turn }))
    },
    removeTurn(panelId, turnId) {
      append(panelId, JSON.stringify({ t: 'drop', id: turnId }))
    },
    appendMeta(panelId, meta) {
      append(panelId, JSON.stringify({ t: 'meta', meta }))
    },
    read(panelId) {
      let text: string
      try {
        text = readFileSync(fileFor(deps.dir, panelId), 'utf8')
      } catch {
        return { turns: [] }
      }
      // Last line per turn id wins, but a turn keeps its FIRST position:
      // a re-written turn is the same turn, not a later one.
      const order: string[] = []
      const byId = new Map<string, TranscriptTurn>()
      let meta: AgentTranscriptMeta | undefined
      let unreadable = 0
      let damaged = 0
      const file = fileFor(deps.dir, panelId)
      let ordinal = -1
      for (const raw of text.split('\n')) {
        if (raw.trim() === '') continue
        ordinal++
        const line = open(file, ordinal, raw)
        if (line === null) { unreadable++; continue }
        let parsed: unknown
        try {
          parsed = JSON.parse(line)
        } catch {
          damaged++
          continue
        }
        if (!isRecord(parsed)) { damaged++; continue }
        if (parsed.t === 'turn' && !isRecord(parsed.turn)) damaged++
        if (parsed.t === 'turn' && isRecord(parsed.turn)) {
          const turn = parsed.turn
          if (typeof turn.id !== 'string' || (turn.role !== 'user' && turn.role !== 'assistant')) { damaged++; continue }
          if (!Array.isArray(turn.blocks) || !turn.blocks.every((b) => isRecord(b) && typeof b.type === 'string')) damaged++
          const stored: TranscriptTurn = {
            id: turn.id,
            role: turn.role,
            // A block with no string `type` would render as "a undefined
            // block": it costs itself, never the turn.
            blocks: Array.isArray(turn.blocks) ? (turn.blocks.filter((b) => isRecord(b) && typeof b.type === 'string') as TranscriptTurn['blocks']) : [],
            at: num(turn.at),
            ...(typeof turn.model === 'string' ? { model: turn.model } : {}),
            ...(isRecord(turn.usage)
              ? { usage: { input: num(turn.usage.input), output: num(turn.usage.output), cacheWrite: num(turn.usage.cacheWrite), cacheRead: num(turn.usage.cacheRead) } }
              : {}),
            ...(turn.delivery === 'queued' || turn.delivery === 'not-delivered' ? { delivery: turn.delivery } : {}),
            ...(typeof turn.deliveryNote === 'string' ? { deliveryNote: turn.deliveryNote } : {})
          }
          if (!byId.has(turn.id)) order.push(turn.id)
          byId.set(turn.id, stored)
        } else if (parsed.t === 'drop' && typeof parsed.id === 'string') {
          if (byId.delete(parsed.id)) order.splice(order.indexOf(parsed.id), 1)
        } else if (parsed.t === 'meta' && isRecord(parsed.meta)) {
          const m = parsed.meta
          const usage = isRecord(m.usage) ? m.usage : {}
          meta = {
            usage: { input: num(usage.input), output: num(usage.output), cacheWrite: num(usage.cacheWrite), cacheRead: num(usage.cacheRead) },
            ...(typeof m.costUsd === 'number' && Number.isFinite(m.costUsd) ? { costUsd: m.costUsd } : {}),
            ...(typeof m.spentUsd === 'number' && Number.isFinite(m.spentUsd) && m.spentUsd >= 0 ? { spentUsd: m.spentUsd } : {}),
            turns: num(m.turns)
          }
        }
      }
      return { turns: order.map((id) => byId.get(id) as TranscriptTurn), ...(meta === undefined ? {} : { meta }), ...(unreadable === 0 ? {} : { unreadable }), ...(damaged === 0 ? {} : { damaged }) }
    },
    drop(panelId) {
      const file = fileFor(deps.dir, panelId)
      nextOrdinal.delete(file)
      sealedThisSession.delete(file)
      try {
        rmSync(file, { force: true })
        // A move cut off by a crash can leave its sealed copy beside the file.
        rmSync(`${file}.enc2.tmp`, { force: true })
      } catch (error) {
        console.warn(`[agent-transcript] could not drop ${panelId}`, error)
      }
    },
    hasSealed() {
      let names: string[] = []
      try {
        names = readdirSync(deps.dir).filter((n) => n.endsWith('.jsonl'))
      } catch (error) {
        // No folder means nothing sealed; a folder that cannot be listed may hold sealed lines.
        return (error as NodeJS.ErrnoException)?.code !== 'ENOENT'
      }
      return names.some((n) => {
        try {
          const text = readFileSync(join(deps.dir, n), 'utf8')
          return text.startsWith(SEALED_PREFIX) || text.includes(`\n${SEALED_PREFIX}`)
        } catch {
          // A file that cannot be read may hold sealed lines: assume it does.
          return true
        }
      })
    },
    async migrateLegacy(openLegacy) {
      const out: TranscriptMigration = { files: 0, lines: 0, kept: 0, deferred: 0 }
      if (!cipherOn() || !existsSync(deps.dir)) return out
      let names: string[] = []
      try { names = readdirSync(deps.dir).filter((n) => n.endsWith('.jsonl')) } catch { return out }
      for (const name of names) await migrateFile(join(deps.dir, name), openLegacy, out)
      // A move cut off by a crash whose chat was then dropped leaves a sealed
      // copy with no file to move into: nothing will ever read it.
      try {
        for (const n of readdirSync(deps.dir)) {
          if (n.endsWith('.jsonl.enc2.tmp') && !existsSync(join(deps.dir, n.slice(0, -'.enc2.tmp'.length)))) rmSync(join(deps.dir, n), { force: true })
        }
      } catch { /* the next launch looks again */ }
      return out
    }
  }
}
