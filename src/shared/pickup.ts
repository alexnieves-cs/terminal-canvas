import { type AdoptableSession, adoptCommand, adoptSentence } from './tmux-adopt'

/**
 * M856 (WF6). PICK UP WHAT IS ALREADY RUNNING, on the first run. A person who
 * installs this app usually has work going already: an agent in a tmux pane,
 * a Claude Code conversation in a repository. The setup card's Sessions step
 * offers both, once (the card shows once), from reads that already exist:
 *
 * - the tmux panes running an agent (`tmux:adoptable`, the same read the empty
 *   canvas offers), each attached through `adoptCommand`, so closing the panel
 *   detaches and the session keeps running;
 * - a Claude Code resume per folder: `claude --resume` run in that folder,
 *   which opens the CLI's own list of that folder's recent conversations. The
 *   app reads none of them; the person picks in the CLI. Folders come from the
 *   tmux panes first, then the recent spawn folders, at most three.
 *
 * Pure, so a plain-node suite drives every arm.
 */

export interface PickUpSpawn { cwd: string; command: string; args: string[]; title: string }

export interface PickUp {
  tmux: { sentence: string; spawns: PickUpSpawn[] } | null
  claude: { label: string; spawn: PickUpSpawn }[]
}

export const PICKUP_WORDS = {
  title: 'Already working?',
  tmuxButton: 'Place them on the canvas',
  resumeButton: 'Resume in',
  after: 'They open on the canvas when setup closes.'
} as const

const MAX_RESUMES = 3

function folderName(dir: string): string {
  const parts = dir.split('/').filter((p) => p !== '')
  return parts[parts.length - 1] ?? dir
}

export function pickUpOffer(input: {
  tmux: { tmuxPath: string; sessions: readonly AdoptableSession[] } | null
  recentDirs: readonly string[]
  claudePath: string | null
}): PickUp | null {
  const sessions = input.tmux?.sessions ?? []
  const tmux = input.tmux === null || sessions.length === 0 ? null : {
    sentence: adoptSentence(sessions),
    spawns: sessions.map((row) => ({ cwd: row.cwd === '' ? '~' : row.cwd, ...adoptCommand(input.tmux!.tmuxPath, row.target), title: `${row.agent} · ${row.session}` }))
  }
  const claude: PickUp['claude'] = []
  if (input.claudePath !== null) {
    const seen = new Set<string>()
    for (const dir of [...sessions.map((row) => row.cwd), ...input.recentDirs]) {
      if (dir === '' || seen.has(dir)) continue
      seen.add(dir)
      const name = folderName(dir)
      claude.push({ label: `Resume a Claude Code conversation in ${name}`, spawn: { cwd: dir, command: input.claudePath, args: ['--resume'], title: `Claude Code · resume in ${name}` } })
      if (claude.length >= MAX_RESUMES) break
    }
  }
  if (tmux === null && claude.length === 0) return null
  return { tmux, claude }
}
