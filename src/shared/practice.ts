/**
 * M836 (FR4). A SAFE FIRST TARGET: the words for the practice repository, so
 * the setup card, the new-task sheet's prefill and the check read one source.
 * The repository itself is made in main (`main/practice-repo.ts`), only when
 * the person presses the button, and only handed to the new-task sheet filled
 * in: nothing starts by itself.
 */
export const PRACTICE = {
  sentence: 'Or practise first: a small repository with one failing test, made in a temporary folder, so nothing real is touched.',
  button: 'Use a practice repository',
  title: 'Make the practice test pass',
  brief: 'This is a practice repository made by Terminal Canvas in a temporary folder. Nothing in it is real code. Running sh test.sh fails. Find out why and fix slugify.sh so the test passes.',
  criteria: ['sh test.sh passes'] as readonly string[]
} as const

export type PracticeResult =
  | { kind: 'ready'; dir: string; git: boolean }
  | { kind: 'refused'; reason: string }

/**
 * M1290. THE FIRST ROOM'S PROJECT: a script that draws a name as a skyline. The
 * goal is one line of drawing with real ways to get it wrong (a name with `&` in
 * it, a name wider than its buildings), so the agent that tries to break it has
 * something to try, and what changed can be seen.
 */
export type PracticeProject = 'skyline'
export const SKYLINE = {
  room: 'Skyline',
  goal: 'Write the name under the skyline',
  check: 'make test',
  sample: 'Hello'
} as const
/** The most a name may hold when a person has theirs drawn. */
export const SKYLINE_NAME_MAX = 60

export type PracticePicture =
  | { kind: 'picture'; svg: string }
  | { kind: 'refused'; reason: string }
