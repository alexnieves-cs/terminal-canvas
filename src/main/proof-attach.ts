import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { parseProof, proofOf, proofPath, proofText } from '@shared/proof'
import type { Receipt } from '@shared/receipt'
import { sameReviewIdentity, type ReviewIdentity } from '@shared/review-identity'
import { contentTree, writeProofFile } from './proof-git'
import type { GitRunner } from './review-engine'

/**
 * M930. A task's receipt, written into its lane as a proof file on the way to
 * a pull request (lane-publish.ts), so it lands in the same commit.
 *
 * Only there, and never earlier: the file is an untracked change like any
 * other, so writing one while a person is still reading would move the lane's
 * review identity and turn their own review and checks stale.
 *
 * The receipt comes from the renderer, and main does not take its word for
 * WHAT it is about: the lane is read again, and a receipt for other content is
 * `moved`, the answer the publisher already gives for a lane that changed.
 */
export type ProofAttach =
  | { kind: 'written'; path: string; tree: string; undo: () => Promise<void> }
  | { kind: 'moved' }
  | { kind: 'none'; why: string }

export interface ProofAttachDeps {
  run: GitRunner
  identityOf: (root: string, base: string) => Promise<ReviewIdentity | undefined>
  now?: () => number
}

export async function attachProof(deps: ProofAttachDeps, lane: string, receipt: Receipt): Promise<ProofAttach> {
  if (receipt.change === undefined) return { kind: 'none', why: 'the receipt does not say which version of the change it is about' }
  const root = await deps.run(['-C', lane, 'rev-parse', '--show-toplevel'])
  if (!root.ok) return { kind: 'none', why: 'the lane could not be read' }
  const top = root.stdout.replace(/\n$/, '')
  if (!sameReviewIdentity(await deps.identityOf(top, receipt.change.base), receipt.change)) return { kind: 'moved' }
  const path = proofPath(receipt.title)
  const file = join(top, path)
  const tree = await contentTree(deps.run, top, { without: path })
  if (tree.kind === 'failed') return { kind: 'none', why: tree.why }
  const before = await fs.readFile(file, 'utf8').catch(() => null)
  const proof = proofOf(receipt, { tree: tree.tree, at: (deps.now ?? Date.now)(), by: 'Terminal Canvas' })
  // Publishing twice with nothing new must not make a commit that only moves a clock.
  const old = before === null ? null : parseProof(before)
  if (old?.kind === 'ok') {
    const same = { ...proof, predicate: { ...proof.predicate, writtenAt: old.proof.predicate.writtenAt } }
    if (proofText(same) === before) return { kind: 'written', path, tree: tree.tree, undo: async () => undefined }
  }
  const wrote = await writeProofFile(top, path, proofText(proof))
  if (!wrote.ok) return { kind: 'none', why: wrote.why }
  return {
    kind: 'written', path, tree: tree.tree,
    undo: async () => {
      if (before === null) await fs.rm(file, { force: true })
      else await writeProofFile(top, path, before)
      await deps.run(['-C', top, 'reset', '-q', '--', path])
    }
  }
}

/** The one shape check a receipt gets as it crosses the bridge; everything past it is the renderer's own type. */
export function receiptFromBridge(raw: unknown): Receipt | undefined {
  const r = raw as Partial<Receipt> | null
  return typeof r === 'object' && r !== null && r.v === 1 && typeof r.title === 'string' && Array.isArray(r.checks) && Array.isArray(r.agents) &&
    Array.isArray(r.proven) && Array.isArray(r.unproven) && Array.isArray(r.asked?.criteria) && r.changed !== undefined ? (r as Receipt) : undefined
}
