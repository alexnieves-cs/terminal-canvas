import { useEffect, useState, type FormEvent, type JSX } from 'react'
import { DOCUMENTATION_PATHS, patternRefusal, ruleWords, type AcceptRule } from '@shared/accept-rules'
import { formatAgo } from '@renderer/shell/format-ago'
import { useLab } from '@renderer/labs/useLabs'
import { useRules } from './rules-store'

/**
 * M962. The rules page: a sentence with blanks. Nothing is filled in and
 * nothing is offered, because a rule lets work in with nobody looking and has
 * to be the person's own idea. The sentence under the blanks is the rule
 * (`ruleWords`), read back before it is saved.
 */
interface Blanks { id?: string; what: '' | 'docs' | 'files'; files: string; into: string; checks: string; root: string }
const EMPTY: Blanks = { what: '', files: '', into: '', checks: '', root: '' }
const lines = (text: string): string[] => [...new Set(text.split('\n').map((l) => l.trim()).filter((l) => l !== ''))]
const pathsOf = (b: Blanks): string[] => (b.what === 'docs' ? [...DOCUMENTATION_PATHS] : lines(b.files))
const blanksOf = (r: AcceptRule): Blanks => ({ id: r.id, what: r.label === 'documentation' ? 'docs' : 'files', files: r.label === 'documentation' ? '' : r.paths.join('\n'), into: r.into, checks: r.checks.join('\n'), root: r.root })
const folderName = (path: string): string => path.split('/').filter((s) => s !== '').pop() ?? path
const USES_SHOWN = 10

export function RulesPane({ purpose }: { purpose: string }): JSX.Element {
  const { on, rules, uses, problem } = useRules()
  const [editing, setEditing] = useState<Blanks | null>(null)
  // M1140. A room's rule is stopped by the same switch, so it shows wherever a room could have one.
  const rooms = useLab('oneZoom')
  return (
    <div className="rd-settings__host" data-rules-pane>
      <p className="rd-settings__lead" data-settings-purpose>{purpose}</p>
      {problem !== undefined && <p className="rules__problem" role="alert">{problem} Write a rule to start again; the old file is kept.</p>}
      {(rules.length > 0 || !on || rooms || uses.some((u) => u.room !== undefined)) && problem === undefined && (
        <ul className="rd-settings__rows">
          <li className="rd-settings__row">
            <span className="rd-settings__name">Use my rules
              <span className="rd-settings__hint">{on ? rooms ? 'Turn this off to stop every rule at once, the rooms’ included.' : 'Turn this off to stop every rule at once.' : 'Every rule is stopped. Nothing is accepted without you.'}</span>
            </span>
            <button type="button" className="rd-settings__switch" role="switch" aria-checked={on} aria-label={`Use my rules, ${on ? 'On' : 'Off'}`} data-rules-switch onClick={() => void window.canvas.rules.setOn(!on)}>{on ? 'On' : 'Off'}</button>
          </li>
        </ul>
      )}
      <section className="rd-settings__section" aria-label="Your rules">
        <h2 className="rd-settings__section-title">Your rules</h2>
        {rules.length === 0 && editing === null && <p className="rules__none">{rooms ? 'You have not written any rules. A room can still accept work by its own rule, which you set in the room.' : 'You have no rules. You accept everything yourself.'}</p>}
        <ul className="rd-settings__rows">
          {rules.map((r) => editing?.id === r.id ? <li key={r.id}><RuleForm start={editing} onDone={() => setEditing(null)} /></li> : (
            <li key={r.id} className="rd-settings__row" data-rule={r.id}>
              <span className="rd-settings__name">{ruleWords(r)}
                <span className="rd-settings__hint" title={r.root}>In {folderName(r.root)}{r.paused === true ? '. Paused' : ''}</span>
              </span>
              <span className="rules__verbs">
                <button type="button" aria-label={`Edit: ${ruleWords(r)}`} onClick={() => setEditing(blanksOf(r))}>Edit</button>
                <button type="button" aria-label={`${r.paused === true ? 'Resume' : 'Pause'}: ${ruleWords(r)}`} data-rule-pause onClick={() => void window.canvas.rules.pause(r.id, r.paused !== true)}>{r.paused === true ? 'Resume' : 'Pause'}</button>
                <button type="button" aria-label={`Delete: ${ruleWords(r)}`} onClick={() => void window.canvas.rules.remove(r.id)}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
        {editing === null ? <button type="button" className="rules__new" data-rule-new onClick={() => setEditing(EMPTY)}>Write a rule</button>
          : editing.id === undefined && <RuleForm start={editing} onDone={() => setEditing(null)} />}
      </section>
      <section className="rd-settings__section" aria-label="When a rule steps aside">
        <h2 className="rd-settings__section-title">When a rule steps aside</h2>
        <p className="rules__fine">A rule leaves the task to you if it changes any other file, if an agent is still working on it, if a comment is open or something you asked for is not confirmed, or if the check did not run on exactly these files with Run checks. It merges on this computer only. It never pushes and never opens a pull request.</p>
      </section>
      {uses.length > 0 && (
        <section className="rd-settings__section" aria-label="Accepted by a rule">
          <h2 className="rd-settings__section-title">Accepted by a rule</h2>
          <ul className="rd-settings__rows">
            {uses.slice(0, USES_SHOWN).map((u) => (
              <li key={u.id} className="rd-settings__row" data-rule-use={u.id}>
                <span className="rd-settings__name">{u.title}
                  <span className="rd-settings__hint">{u.words}</span>
                </span>
                <span className="rd-settings__value" title={u.files.join('\n')}>{u.sha === undefined ? 'Interrupted, check your branch' : `${u.files.length} ${u.files.length === 1 ? 'file' : 'files'}, ${formatAgo(u.at)}`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function RuleForm({ start, onDone }: { start: Blanks; onDone: () => void }): JSX.Element {
  const [b, setB] = useState(start)
  const [said, setSaid] = useState<string | null>(null)
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    void window.canvas.spawn.recent().then((r) => { if (Array.isArray(r)) setRecent(r.filter((x): x is string => typeof x === 'string')) }, () => undefined)
  }, [])
  const change = (next: Partial<Blanks>): void => { setB((cur) => ({ ...cur, ...next })); setSaid(null) }
  const paths = pathsOf(b), checks = lines(b.checks), into = b.into.trim()
  const whole = paths.length > 0 && checks.length > 0 && into !== ''
  const save = (e: FormEvent): void => {
    e.preventDefault()
    const why = b.what === '' ? 'Choose what this rule is about' : paths.map(patternRefusal).find((x) => x !== null)
    if (why != null) { setSaid(why); return }
    void window.canvas.rules.save({ ...(b.id === undefined ? {} : { id: b.id }), root: b.root.trim(), into, paths, checks }).then(
      (r) => { if (r.ok) onDone(); else setSaid(r.reason) },
      () => setSaid('The rule could not be saved')
    )
  }
  return (
    <form className="rules__form" data-rule-form data-edit-owner="" onSubmit={save}>
      <label className="rules__blank">
        <span>Changes to</span>
        <select autoFocus className="rd-settings__select" data-rule-what value={b.what} onChange={(e) => change({ what: e.target.value as Blanks['what'] })}>
          <option value="" disabled>Choose what it is about</option>
          <option value="docs">Documentation ({DOCUMENTATION_PATHS.join(', ')})</option>
          <option value="files">Files I name</option>
        </select>
      </label>
      {b.what === 'files' && (
        <label className="rules__blank">
          <span>Files<small>One per line. docs/ is a folder and everything in it, *.css is that ending anywhere.</small></span>
          <textarea className="rd-settings__input" rows={3} spellCheck={false} data-rule-files value={b.files} onChange={(e) => change({ files: e.target.value })} />
        </label>
      )}
      {b.what !== '' && <p className="rules__fine">Files that give agents instructions or decide what a check does, like CLAUDE.md, package.json and anything starting with a dot, are never included unless you name them.</p>}
      <label className="rules__blank">
        <span>may merge into</span>
        <input className="rd-settings__input" spellCheck={false} data-rule-into aria-label="The branch it may merge into" value={b.into} onChange={(e) => change({ into: e.target.value })} />
      </label>
      <label className="rules__blank">
        <span>when this passes<small>One command per line, as you type it into Run checks.</small></span>
        <textarea className="rd-settings__input" rows={2} spellCheck={false} data-rule-checks value={b.checks} onChange={(e) => change({ checks: e.target.value })} />
      </label>
      <label className="rules__blank">
        <span>in the repository at</span>
        <input className="rd-settings__input" spellCheck={false} list="rules-folders" data-rule-root value={b.root} onChange={(e) => change({ root: e.target.value })} />
        <datalist id="rules-folders">{recent.map((r) => <option key={r} value={r} />)}</datalist>
      </label>
      <p className="rules__words" data-rule-words aria-live="polite">{whole ? ruleWords({ paths, checks, into, ...(b.what === 'docs' ? { label: 'documentation' as const } : {}) }) : 'Fill in the blanks to read your rule here.'}</p>
      {said !== null && <p className="rd-settings__refusal" role="alert">{said}.</p>}
      <span className="rules__verbs">
        <button type="submit" className="rules__save" data-rule-save>{b.id === undefined ? 'Save this rule' : 'Save the change'}</button>
        <button type="button" onClick={onDone}>Cancel</button>
      </span>
    </form>
  )
}
