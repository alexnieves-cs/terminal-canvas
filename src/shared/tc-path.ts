/* M852 (WF1). `tc` on the PATH in one click: which profile, which line, and
   what main's dialog says. Pure, so verify:tc-path pins it without a Mac.

   WHAT IT WRITES, AND WHERE. One marked line appended to the person's own
   shell profile, the one a NEW terminal window reads (zsh ~/.zshrc, bash on
   macOS ~/.bash_profile, since Terminal opens login shells, fish its
   config.fish, anything else ~/.profile). The line puts the app's own bin
   folder, where main already keeps the `tc` launcher (M54), first on the
   PATH. Nothing else is written: no /usr/local/bin link, no sudo, nothing
   the person cannot open and read. A profile that already names the folder
   is left as it is. */

/** The comment above the line, so a person reading their profile knows where it came from. */
export const TC_PATH_MARK = '# Added by Terminal Canvas: the tc command on the PATH'

export type ShellKind = 'zsh' | 'bash' | 'fish' | 'other'

export function shellKind(shell: string | undefined): ShellKind {
  const name = (shell ?? '').split('/').pop() ?? ''
  return name === 'zsh' || name === 'bash' || name === 'fish' ? name : 'other'
}

export function profileFor(kind: ShellKind, home: string): string {
  if (kind === 'zsh') return `${home}/.zshrc`
  if (kind === 'bash') return `${home}/.bash_profile`
  if (kind === 'fish') return `${home}/.config/fish/config.fish`
  return `${home}/.profile`
}

export type TcPathPlan =
  | { kind: 'present'; file: string; binDir: string }
  | { kind: 'add'; file: string; binDir: string; line: string; text: string }
  | { kind: 'refused'; file: string; binDir: string; reason: string }

/**
 * What one press would do. `profileText` is the profile as it stands ('' when
 * it does not exist). A folder name that cannot be written inside double
 * quotes as it is (a quote, a $, a backtick, a backslash, a newline) is
 * refused rather than escaped: a line the person cannot read at a glance is
 * not one the dialog can honestly show them.
 */
export function tcPathPlan(input: { home: string; shell: string | undefined; binDir: string; profileText: string }): TcPathPlan {
  const home = input.home.replace(/\/+$/, '')
  const kind = shellKind(input.shell)
  const file = profileFor(kind, home)
  const binDir = input.binDir.replace(/\/+$/, '')
  if (!binDir.startsWith('/') || /["$`\\\n\r]/.test(binDir)) return { kind: 'refused', file, binDir, reason: 'the app folder has a character a shell line cannot hold as it is' }
  if (input.profileText.includes(binDir)) return { kind: 'present', file, binDir }
  const line = kind === 'fish' ? `set -gx PATH "${binDir}" $PATH` : `export PATH="${binDir}:$PATH"`
  const lead = input.profileText === '' || input.profileText.endsWith('\n') ? '' : '\n'
  return { kind: 'add', file, binDir, line, text: `${lead}\n${TC_PATH_MARK}\n${line}\n` }
}

export interface TcPathDialog {
  type: 'question' | 'info' | 'warning'
  message: string
  detail: string
  buttons: string[]
  defaultId: number
  cancelId: number
}

/** Main's dialog. On `add` the button names the file and the detail shows the very line. */
export function tcPathDialog(plan: TcPathPlan, home: string): TcPathDialog {
  const tilde = (p: string): string => (home !== '' && p.startsWith(`${home}/`) ? `~${p.slice(home.length)}` : p)
  const file = tilde(plan.file)
  if (plan.kind === 'present') {
    return { type: 'info', message: 'tc is already on the PATH', detail: `${file} already names ${tilde(plan.binDir)}. Open a new terminal window and run: tc status`, buttons: ['OK'], defaultId: 0, cancelId: 0 }
  }
  if (plan.kind === 'refused') {
    return { type: 'warning', message: 'tc cannot be put on the PATH from here', detail: `${plan.reason}: ${plan.binDir}. Run it by its full path, or add that folder to your PATH by hand.`, buttons: ['OK'], defaultId: 0, cancelId: 0 }
  }
  return {
    type: 'question',
    message: `Put tc on the PATH in ${file}?`,
    detail: [
      `This adds two lines to the end of ${file}, a comment and:`,
      plan.line,
      `That folder is where the app keeps its tc command. Nothing else is written, and you can delete the two lines at any time.`,
      'Then open a new terminal window and run: tc status'
    ].join('\n\n'),
    buttons: ['Cancel', `Add to ${file}`],
    // Cancel is the default, so Return dismisses rather than writes.
    defaultId: 0,
    cancelId: 0
  }
}
