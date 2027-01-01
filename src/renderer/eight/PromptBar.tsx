import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ClipboardEvent, type DragEvent, type JSX, type KeyboardEvent, type Ref } from 'react'
import { Button, IconButton } from './controls'
import { CloseGlyph, FileGlyph, PictureGlyph, PlusGlyph, StopGlyph, VoiceGlyph } from './glyphs'
import { LeadOrb } from './LeadOrb'
import type { Pasteboard } from './pasteboard'
import { MarkLayer, markAt, markUnder, type PromptMark } from './prompt-marks'
import './prompt-bar.css'

export interface PromptAttachment { id: string; name: string; kind: 'file' | 'picture'; /** It could not be taken, and why. Shown, never sent. */ problem?: string }
export interface PromptHandle { focus(): void }

export interface PromptBarProps {
  value: string
  onChange: (text: string) => void
  /** Enter, or the button. Never called with nothing to send. The host clears `value`. */
  onSend: () => void
  /** What it is talking to: `Say what you want done`, `Tell Payments what you want`. Its name, too. */
  placeholder: string
  sendLabel?: string
  attachments?: readonly PromptAttachment[]
  /** Dropped, pasted or picked. Absent, the bar takes text only and says nothing about files. */
  onFiles?: (files: File[]) => void
  onRemoveAttachment?: (id: string) => void
  /** `appPasteboard()` in the app, once, outside render. Without it a pasted picture is lost there. */
  pasteboard?: Pasteboard
  /** A pasted picture that cannot be taken, and why: too large, not a picture. */
  onRefused?: (why: string) => void
  /** Opens what the lead has been doing. Absent, the orb is only a picture. */
  onLead?: () => void
  leadOpen?: boolean
  /** Absent where the app cannot listen: a microphone that does nothing is worse than none. */
  onSpeak?: () => void
  /** M1262. For a microphone that is held: its own presses, in place of the click `onSpeak` is. Nothing without `onSpeak`, which is what puts the button there. `onClick` is how the keyboard and a screen reader press it. */
  speak?: Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'onPointerDown'> & { label: string }
  listening?: boolean
  /** The lead is thinking: the ring quickens. With `onStop`, the button stops it. */
  thinking?: boolean
  onStop?: () => void
  /** Agents are at work: the ring and the orb move slowly. False, they rest. */
  awake?: boolean
  /** Escape with nothing to close: hand the keyboard back to the canvas. */
  onLeave?: () => void
  disabled?: boolean
  /** Names in what is typed, sorted and apart: each is tinted and underlined where it stands. */
  marks?: readonly PromptMark[]
  /** ⌘-click on one, ⌘Enter with the caret in it, or the button that comes in a line above the words. Absent, they are only shown. */
  onOpenMark?: (index: number) => void
  ref?: Ref<PromptHandle>
}

const NO_MARKS: readonly PromptMark[] = []
/** Room for about six lines, then it scrolls. */
const MAX_HEIGHT = 168
const ONE_LINE = 40
/** Under this there is no room to say anything beside the buttons, so the words always go above them. */
const TIGHT = 170

/** Where the caret stands, or -1 with something selected. */
const caretOf = (el: HTMLTextAreaElement): number => (el.selectionStart === el.selectionEnd ? el.selectionStart : -1)

/** The one place you say what you want. Enter sends, Shift and Enter breaks the line. */
export function PromptBar({
  value, onChange, onSend, placeholder, sendLabel = 'Start', attachments = [], onFiles, onRemoveAttachment, pasteboard, onRefused, onLead, leadOpen,
  onSpeak, speak, listening = false, thinking = false, onStop, awake = true, onLeave, disabled = false, marks = NO_MARKS, onOpenMark, ref
}: PromptBarProps): JSX.Element {
  const text = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  /** One sweep of light along the ring for each send. */
  const [sends, setSends] = useState(0)
  const [focused, setFocused] = useState(false)
  const [over, setOver] = useState(false)
  const quiet = useRef(0)
  const [tall, setTall] = useState(false)
  const layer = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const [caret, setCaret] = useState(-1)
  const [placed, setPlaced] = useState(false)
  const words = useRef(value)
  const pressed = useRef(-1)
  // Only while the bar has the keyboard: a button over a bar nobody is in would be in the way.
  const at = onOpenMark === undefined || disabled || !focused ? -1 : markAt(marks, value.length, caret)
  // Not while a name is only being written: the button takes a line of its own, and the bar would jump at each one.
  const offered = placed ? at : -1
  // React's onSelect waits for a key or the mouse, and dictated words come with neither.
  const named = marks.length > 0 && onOpenMark !== undefined
  useEffect(() => {
    if (!named) return undefined
    let was = -1
    const read = (): void => {
      const el = text.current
      if (el === null || document.activeElement !== el) return
      const now = caretOf(el), wrote = el.value !== words.current
      words.current = el.value
      if (wrote) setPlaced(false); else if (now !== was) setPlaced(true)
      was = now
      setCaret(now)
    }
    read()
    document.addEventListener('selectionchange', read)
    return () => document.removeEventListener('selectionchange', read)
  }, [named])
  /** The layer has the field's own width, less its scrollbar, and is scrolled as far. */
  const follow = (): void => {
    const el = text.current, under = layer.current
    if (el === null || under === null) return
    under.style.left = `${el.offsetLeft}px`
    under.style.top = `${el.offsetTop}px`
    under.style.width = `${el.clientWidth}px`
    under.style.height = `${el.clientHeight}px`
    under.scrollTop = el.scrollTop
    const word = under.querySelector<HTMLElement>(`[data-at="${offered}"]`), over = opener.current
    if (word !== null && over !== null) over.style.marginLeft = `${Math.max(0, Math.min(under.offsetLeft + word.offsetLeft, under.offsetWidth - over.offsetWidth))}px`
  }
  // Emptied by a send: the same words again are written again.
  if (value === '') words.current = ''
  useImperativeHandle(ref, () => ({ focus: () => text.current?.focus({ preventScroll: true }) }), [])

  const good = attachments.filter((a) => a.problem === undefined)
  const ready = !disabled && (value.trim() !== '' || good.length > 0)
  const stopping = thinking && onStop !== undefined && !ready

  // Past one line the words take the bar's whole width and the buttons sit under them. That
  // is wider, so the same words may fit one line again: whether to fold is always asked of the
  // NARROW width, tall or not. Asked of the width it has, the bar would flip on every key.
  const grow = (): void => {
    const el = text.current, row = el?.closest<HTMLElement>('.z8-prompt__row')
    if (el === null || row === null || row === undefined) return
    // Added up, not measured on the field: that only tells while the bar is folded. Two pixels for rounding.
    const css = getComputedStyle(row)
    const others = [...row.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.contains(el) && c.offsetWidth > 0)
    const narrow = Math.floor(row.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - others.reduce((sum, c) => sum + c.offsetWidth + parseFloat(css.columnGap), 0)) - 2
    el.style.height = '0'
    el.style.width = `${narrow}px`
    const wraps = el.scrollHeight > ONE_LINE
    el.style.width = ''
    const want = el.scrollHeight
    el.style.height = `${Math.min(MAX_HEIGHT, want)}px`
    el.style.overflowY = want > MAX_HEIGHT ? 'auto' : 'hidden'
    setTall(narrow < TIGHT || (el.value !== '' && wraps))
    follow()
  }
  useLayoutEffect(grow, [value, tall, onSpeak === undefined, onFiles === undefined, sendLabel, stopping])
  useLayoutEffect(follow, [marks, offered, value])
  const latestGrow = useRef(grow)
  latestGrow.current = grow
  // A narrower window or a face that lands late wraps the same words differently.
  useEffect(() => {
    const el = text.current
    if (el === null) return
    let width = el.clientWidth
    const seen = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; latestGrow.current() } })
    seen.observe(el)
    void document.fonts?.ready.then(() => latestGrow.current())
    return () => seen.disconnect()
  }, [])

  // With nothing to send the button puts you in the field: it is never dead, and never sends nothing.
  const send = (): void => { if (ready) { setSends((n) => n + 1); onSend() } else text.current?.focus({ preventScroll: true }) }
  // Asked of the field, and not of what was last heard: that comes after the key, and this one would start work.
  const nameHere = (el: HTMLTextAreaElement): number => (onOpenMark === undefined ? -1 : markAt(marks, value.length, caretOf(el)))
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // Enter picks a word in a Japanese or Chinese keyboard: that is not a send.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter' && !event.shiftKey && !event.altKey) { event.preventDefault(); if (event.repeat) return; const name = event.metaKey || event.ctrlKey ? nameHere(event.currentTarget) : -1; if (name >= 0) onOpenMark?.(name); else send() }
    else if (event.key === 'Escape' && onLeave !== undefined) { event.preventDefault(); event.stopPropagation(); text.current?.blur(); onLeave() }
  }
  const take = (list: FileList | null | undefined): boolean => {
    const files = [...(list ?? [])]
    if (files.length === 0 || onFiles === undefined || disabled) return false
    onFiles(files)
    text.current?.focus({ preventScroll: true })
    return true
  }
  const onPaste = (event: ClipboardEvent): void => {
    // A cell from a spreadsheet arrives as words AND a picture of them. The words are what was meant.
    if (event.clipboardData.getData('text/plain') !== '') return
    if (take(event.clipboardData.files)) event.preventDefault()
  }
  const latest = useRef({ onFiles, onRefused, disabled })
  latest.current = { onFiles, onRefused, disabled }
  useEffect(() => pasteboard?.onWordless(() => {
    if (document.activeElement !== text.current || latest.current.onFiles === undefined) return
    void pasteboard.picture().then((got) => {
      if (got === null || latest.current.disabled) return
      if (got instanceof File) latest.current.onFiles?.([got])
      else latest.current.onRefused?.(got.refused)
    }).catch(() => latest.current.onRefused?.('The picture could not be read from the clipboard.'))
  }), [pasteboard])
  const files = (event: DragEvent): boolean => onFiles !== undefined && !disabled && event.dataTransfer.types.includes('Files')
  // Not a count of enters and leaves: a button that goes away under the file takes its leave with it.
  // A drag that is still here says so many times a second, so silence means it has gone.
  const hovering = (): void => { setOver(true); window.clearTimeout(quiet.current); quiet.current = window.setTimeout(() => setOver(false), 700) }
  const gone = (): void => { window.clearTimeout(quiet.current); setOver(false) }
  useEffect(() => () => window.clearTimeout(quiet.current), [])
  const drag = {
    onDragEnter: (event: DragEvent) => { if (files(event)) { event.preventDefault(); hovering() } },
    onDragOver: (event: DragEvent) => { if (files(event)) { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'copy'; hovering() } },
    onDragLeave: (event: DragEvent) => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) gone() },
    onDrop: (event: DragEvent) => {
      gone()
      // Stopped here: the canvas behind opens a dropped file as a panel.
      if (files(event)) { event.preventDefault(); event.stopPropagation(); take(event.dataTransfer.files) }
    }
  }
  const { label: speakLabel, ...speakRest } = speak ?? { label: 'Speak' }
  const orb = <LeadOrb size={56} energy={thinking || listening ? 1 : focused && value !== '' ? 0.35 : 0} awake={awake || focused} />

  return (
    <form
      className="z8-prompt" data-over={(over && !disabled) || undefined} data-tall={tall || undefined} data-round={(!tall && attachments.length === 0 && offered < 0) || undefined}
      data-lit={thinking || listening ? 'high' : focused ? 'on' : awake ? 'low' : undefined}
      onSubmit={(event) => { event.preventDefault(); send() }}
      onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}
      {...drag}
    >
      <span className="z8-prompt__glow" aria-hidden="true"><i /></span>
      <span className="z8-prompt__ring" aria-hidden="true"><i />{sends > 0 && <b key={sends} />}</span>
      <div className="z8-prompt__paper">
        {attachments.length > 0 && (
          <ul className="z8-prompt__files" aria-label="Attached">
            {attachments.map((a) => (
              <li key={a.id} data-problem={a.problem !== undefined || undefined} title={a.problem === undefined ? a.name : `${a.name} ${a.problem}`}>
                {a.kind === 'picture' ? <PictureGlyph /> : <FileGlyph />}
                <span>{a.name}</span>{a.problem !== undefined && <em>{a.problem}</em>}
                {onRemoveAttachment !== undefined && (
                  <button type="button" aria-label={`Remove ${a.name}`} onClick={() => { onRemoveAttachment(a.id); text.current?.focus({ preventScroll: true }) }}><CloseGlyph size={14} /></button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="z8-prompt__row">
          {onLead === undefined ? <span className="z8-prompt__orb">{orb}</span>
            : <button type="button" className="z8-prompt__orb" aria-label="What the lead has been doing" aria-expanded={leadOpen} onClick={onLead}>{orb}</button>}
          <div className="z8-prompt__field">
          {/* Drawn, because a textarea cuts its own placeholder mid-letter instead of ending it with an ellipsis. */}
          {value === '' && <span aria-hidden="true">{placeholder}</span>}
          {marks.length > 0 && value !== '' && <MarkLayer ref={layer} value={value} marks={marks} />}
          <textarea
            ref={text} rows={1} value={value} aria-label={placeholder} disabled={disabled} spellCheck
            onChange={(event) => onChange(event.target.value)} onKeyDown={onKey} onPaste={onPaste}
            onScroll={follow}
            // Asked when the button goes down: the caret comes into the name then, and the line for the button moves the words.
            onMouseDown={(event) => { pressed.current = event.metaKey || event.ctrlKey ? markUnder(layer.current, event.clientX, event.clientY) : -1 }}
            onClick={(event) => {
              // Where the caret stood already, nothing else would say that it was put there.
              setPlaced(true)
              // One with no press before it is an assistive tool's: what was pressed and let go elsewhere is not its business.
              if (event.detail > 0 && pressed.current >= 0) onOpenMark?.(pressed.current)
              pressed.current = -1
            }}
          />
          {/* Next in the Tab order after the words, and drawn over them in a line of its own: whatever stands above the bar stays clear. */}
          {offered >= 0 && <button ref={opener} type="button" className="z8-prompt__open" onClick={() => onOpenMark?.(offered)}><span>Open {marks[offered]!.label}</span><kbd aria-hidden="true">⌘↩</kbd></button>}
          </div>
          {onFiles !== undefined && (
            <>
              <input ref={picker} type="file" multiple hidden tabIndex={-1} onChange={(event) => { take(event.target.files); event.target.value = '' }} />
              <IconButton label="Attach a file" disabled={disabled} onClick={() => picker.current?.click()}><PlusGlyph /></IconButton>
            </>
          )}
          {onSpeak !== undefined && <IconButton label={listening ? 'Stop listening' : speakLabel} on={listening} disabled={disabled} onClick={onSpeak} {...speakRest}><VoiceGlyph /></IconButton>}
          {stopping ? <Button key="stop" big onClick={onStop}><StopGlyph />Stop</Button>
            : <Button key="send" type="submit" look="main" big disabled={disabled}>{sendLabel}</Button>}
        </div>
      </div>
      {over && !disabled && <span className="z8-prompt__drop">Drop to attach</span>}
    </form>
  )
}
