import { readFileSync, realpathSync } from 'node:fs'
import { parseReviewIdentity, sameReviewIdentity, type ReviewIdentity } from '../shared/review-identity'
import { writeFileAtomic } from './atomic-file'

/**
 * M932. The app's own commit is not a change to what was read.
 *
 * Opening a pull request commits the reviewed files and adds the task's proof
 * file, and both move the lane's content hash: the proof is a new file, and a
 * file that was untracked is hashed another way once it is committed. The
 * person's review and their receipt then read stale over work nobody touched,
 * so a second press (after signing in to gh, say) was refused.
 *
 * What is kept is ONE HASH PER PUBLISH, not a path to skip: "in this folder,
 * the content `now` is the content `read`, plus the proof this app wrote". The
 * hash covers every byte of the lane's change, so an edit anywhere, to the
 * proof file or beside it in `.proof/`, is another hash and reads as changed.
 * Leaving out `.proof/`, or even the one path, would give an agent a place to
 * hide an edit. attachProof's `settle` is the only writer, and records only
 * what it has just checked.
 *
 * In the app's own folder and never in the repository, whose files an agent
 * writes. A file that cannot be read means nothing is known, which reads as
 * changed: the safe direction.
 */
export interface ProofReads {
  /** What a content hash read from disk IS, and the proof file to leave out of its rows. Itself when nothing is known. */
  resolve(root: string, now: ReviewIdentity): { identity: ReviewIdentity; proof?: string }
  /** `proof` only when the file was not part of what the person read. */
  record(root: string, now: ReviewIdentity, read: ReviewIdentity, proof?: string): void
  /** True when `path` is a proof this app added to that read. */
  added(root: string, read: ReviewIdentity, path: string): boolean
}

interface Row { root: string; now: ReviewIdentity; read: ReviewIdentity; proof?: string }

const MAX = 500
/** git answers /private/var where a record says /var. */
const real = (p: string): string => { try { return realpathSync(p) } catch { return p } }

const parse = (raw: unknown): Row[] => {
  const rows = (raw as { v?: unknown; rows?: unknown } | null)
  if (typeof rows !== 'object' || rows === null || rows.v !== 1 || !Array.isArray(rows.rows)) return []
  return rows.rows.flatMap((r: Partial<Record<keyof Row, unknown>> | null) => {
    const now = parseReviewIdentity(r?.now), read = parseReviewIdentity(r?.read)
    if (typeof r?.root !== 'string' || now === undefined || read === undefined || now.base !== read.base) return []
    return [{ root: r.root, now, read, ...(typeof r.proof === 'string' ? { proof: r.proof } : {}) }]
  }).slice(-MAX)
}

export function createProofReads(deps: { file: string }): ProofReads {
  let rows: Row[] | null = null
  const all = (): Row[] => {
    if (rows === null) { try { rows = parse(JSON.parse(readFileSync(deps.file, 'utf8'))) } catch { rows = [] } }
    return rows
  }
  return {
    resolve(root, now) {
      const hit = all().length === 0 ? undefined : all().find((r) => sameReviewIdentity(r.now, now) && r.root === real(root))
      return hit === undefined ? { identity: now } : { identity: hit.read, ...(hit.proof === undefined ? {} : { proof: hit.proof }) }
    },
    record(root, now, read, proof) {
      const at = real(root)
      if (now.base !== read.base || sameReviewIdentity(now, read)) return
      rows = [...all().filter((r) => !(r.root === at && sameReviewIdentity(r.now, now))), { root: at, now, read, ...(proof === undefined ? {} : { proof }) }].slice(-MAX)
      // Kept in memory whatever happens: a full disk costs the next launch a re-read, not this one.
      try { writeFileAtomic(deps.file, JSON.stringify({ v: 1, rows }), { mkdir: true, mode: 0o600 }) } catch { /* above */ }
    },
    added(root, read, path) {
      const at = real(root)
      return all().some((r) => r.root === at && r.proof === path && sameReviewIdentity(r.read, read))
    }
  }
}
