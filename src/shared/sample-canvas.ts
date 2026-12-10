/**
 * M833 (FR3). THE SAMPLE CANVAS: what a person with no agent CLI installed
 * can open from the setup card, so the app is a working canvas before any
 * install. Two SCRIPTED agents and one real shell, each a terminal panel.
 *
 * Labelled everywhere it shows: every panel's title begins `Sample · `, each
 * scripted agent's first line says it is scripted, and a strip on the canvas
 * says "Sample canvas" with Clear sample beside it, which closes every
 * sample panel in one click. The title prefix is the mark: no new record in
 * the layout file, and a sample panel the person renamed has become theirs.
 *
 * A scripted agent is `/bin/sh -c <script>`: fixed lines printed with
 * pauses, then a loop that answers anything typed with the same sentence.
 * It reads nothing, writes nothing and reaches no network. The script is
 * built from the constants below, which hold no single quote (checked), so
 * quoting each line in single quotes is the whole escape.
 *
 * Pure: `verify:onboarding sample.*`.
 */

export const SAMPLE_TITLE_PREFIX = 'Sample · '

export interface SampleObject {
  key: string
  title: string
  /** The scripted lines, printed one per beat. Absent: a real login shell. */
  lines?: readonly string[]
  /** Relative to the canvas centre, in world units: the panel's centre. */
  dx: number
  dy: number
}

/** What a scripted agent answers to anything typed into it. */
export const SAMPLE_REPLY = 'This is a sample agent, so it only replays a script. Install an agent CLI and open setup again to talk to a real one.'

export const SAMPLE_OBJECTS: readonly SampleObject[] = [
  {
    key: 'builder', title: `${SAMPLE_TITLE_PREFIX}agent fixing a test`, dx: -470, dy: 0,
    lines: [
      '[sample] A scripted agent. No agent CLI is running here.',
      '> Fix the failing test in src/date.test.ts',
      'Reading src/date.ts and src/date.test.ts',
      'The test expects 2026-12-31 to roll over to 2027-01-01. The code adds 1 to the day only.',
      'Editing src/date.ts: use the Date object to add a day.',
      'Running npm test: 12 passed.',
      'Done. One file changed. Review the diff before you keep it.'
    ]
  },
  {
    key: 'asker', title: `${SAMPLE_TITLE_PREFIX}agent that needs you`, dx: 0, dy: 0,
    lines: [
      '[sample] A scripted agent. No agent CLI is running here.',
      '> Update the README for the new install steps',
      'I found two install sections. Should I merge them into one? (type anything)'
    ]
  },
  { key: 'shell', title: `${SAMPLE_TITLE_PREFIX}a real shell`, dx: 470, dy: 0 }
]

/** Whether a panel title marks a sample panel. */
export function isSampleTitle(title: string | undefined): boolean {
  return typeof title === 'string' && title.startsWith(SAMPLE_TITLE_PREFIX)
}

/** The POSIX script a scripted agent runs. */
export function sampleScript(lines: readonly string[]): string {
  const say = (line: string): string => `printf '%s\\n' '${line}'`
  return [...lines.flatMap((line, i) => i === 0 ? [say(line)] : ['sleep 1', say(line)]), `while read _; do ${say(SAMPLE_REPLY)}; done`].join('; ')
}

/** The spawn for one sample object: a scripted agent's argv, or a login shell. */
export function sampleSpawn(object: SampleObject): { cwd: string; command?: string; args: string[] } {
  return object.lines === undefined ? { cwd: '~', args: [] } : { cwd: '~', command: '/bin/sh', args: ['-c', sampleScript(object.lines)] }
}

/** The card's offer, shown only when no agent CLI was found. */
export const SAMPLE_OFFER = {
  sentence: 'Nothing installed yet? Open a sample canvas: two scripted agents and a real shell. Nothing real runs, and one click clears it.',
  button: 'Open a sample canvas'
} as const

/** The strip on the canvas while a sample panel is open. */
export const SAMPLE_STRIP = {
  sentence: 'Sample canvas: two scripted agents and a real shell. Clear sample closes all three.',
  clear: 'Clear sample'
} as const
