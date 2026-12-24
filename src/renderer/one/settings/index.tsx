import { useCallback, useEffect, useRef, useState, type JSX, type ReactNode } from 'react'
import { GearGlyph, IconButton, Sheet } from '@renderer/eight'
import type { PartProps } from '../contract'
import { ChoiceLine, SwitchLine } from './parts'
import { filledSections, type SectionProps } from './sections'
import { settingNow, useSetting, useUnread } from './use-setting'
import './settings.css'

/**
 * M1280. THE NEW WINDOW'S SETTINGS: one sheet, from the button at the top right and from ⌘, at every level.
 * It has what the new window itself obeys. The rest is still in the current app, and it says so.
 */
export default function SettingsPart(part: PartProps): JSX.Element {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // On the window's own root and never on `window`, which hears no key while the current app is covered (covered.ts).
    const root = button.current?.closest<HTMLElement>('.one')
    if (root == null) return undefined
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== ',' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.defaultPrevented || e.isComposing) return
      // Ctrl and a comma belong to a program in a terminal. ⌘ never reaches one.
      if (!e.metaKey && e.target instanceof Element && e.target.closest('.xterm') !== null) return
      e.preventDefault()
      if (!e.repeat) setOpen((was) => !was)
    }
    root.addEventListener('keydown', onKey)
    return () => root.removeEventListener('keydown', onKey)
  }, [])
  // Read as the window opens, for whatever obeys a setting without being drawn.
  useEffect(() => { settingNow('appearance.theme') }, [])
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <IconButton ref={button} className="one-set__open" label="Settings" aria-haspopup="dialog" aria-expanded={open} title="Settings (⌘,)" onClick={() => setOpen(true)}><GearGlyph /></IconButton>
      {open && <Sheet modal title="Settings" className="one-set" onClose={close}><Sections engine={part.engine} place={part.place} go={(to) => { close(); part.go(to) }} /></Sheet>}
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return <section aria-label={title}><h3>{title}</h3><div className="one-set__lines">{children}</div></section>
}

type Theme = 'system' | 'light' | 'dark'
const THEMES: readonly { id: Theme; label: string }[] = [{ id: 'system', label: 'Same as the Mac' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]

function Sections(props: SectionProps): JSX.Element {
  const theme = useSetting<Theme>('appearance.theme')
  const contrast = useSetting<boolean>('accessibility.highContrast')
  const unread = useUnread()
  return (
    <>
      {unread !== null && <p className="one-set__unread" role="alert">Your settings could not be read, so these may not be what you chose. Close this and open it again to try once more. ({unread})</p>}
      <Section title="Look">
        <ChoiceLine title="Theme" value={theme.value} options={THEMES} onChange={theme.set} problem={theme.problem} />
        <SwitchLine title="Increase contrast" words="Stronger lines, and no see-through paper." on={contrast.value} onChange={contrast.set} problem={contrast.problem} />
      </Section>
      {filledSections().map(({ id, title, Body }) => <Section key={id} title={title}><Body {...props} /></Section>)}
      <p className="one-set__rest">Everything else is in the current app’s settings.</p>
    </>
  )
}
