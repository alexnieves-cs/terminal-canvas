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
