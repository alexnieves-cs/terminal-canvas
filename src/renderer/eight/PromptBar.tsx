import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type JSX, type KeyboardEvent, type Ref } from 'react'
import { Button, IconButton } from './controls'
import { CloseGlyph, FileGlyph, PictureGlyph, PlusGlyph, StopGlyph, VoiceGlyph } from './glyphs'
import { LeadOrb } from './LeadOrb'
import type { Pasteboard } from './pasteboard'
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
  listening?: boolean
  /** The lead is thinking: the ring quickens. With `onStop`, the button stops it. */
  thinking?: boolean
  onStop?: () => void
  /** Agents are at work: the ring and the orb move slowly. False, they rest. */
  awake?: boolean
  /** Escape with nothing to close: hand the keyboard back to the canvas. */
  onLeave?: () => void
  disabled?: boolean
  ref?: Ref<PromptHandle>
}

/** Room for about six lines, then it scrolls. */
const MAX_HEIGHT = 168

/** The one place you say what you want. Enter sends, Shift and Enter breaks the line. */
export function PromptBar({
  value, onChange, onSend, placeholder, sendLabel = 'Start', attachments = [], onFiles, onRemoveAttachment, pasteboard, onRefused, onLead, leadOpen,
  onSpeak, listening = false, thinking = false, onStop, awake = true, onLeave, disabled = false, ref
}: PromptBarProps): JSX.Element {
  const text = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  // Enter and leave fire for every child a drag crosses, so they are counted.
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const [tall, setTall] = useState(false)
  useImperativeHandle(ref, () => ({ focus: () => text.current?.focus({ preventScroll: true }) }), [])

  const good = attachments.filter((a) => a.problem === undefined)
  const ready = !disabled && (value.trim() !== '' || good.length > 0)
  const stopping = thinking && onStop !== undefined && !ready

  // Past one line the words take the bar's whole width and the buttons sit under them. That
  // is wider, so the same words may fit one line again: the length that made it tall is kept,
  // and only something shorter folds it back. Without that it would flip on every key.
  const tallAt = useRef<number | null>(null)
  const grow = (): void => {
    const el = text.current
    if (el === null) return
    el.style.height = '0'
    const want = el.scrollHeight
    el.style.height = `${Math.min(MAX_HEIGHT, want)}px`
    el.style.overflowY = want > MAX_HEIGHT ? 'auto' : 'hidden'
    const lines = want > 40
    if (tallAt.current === null) { if (lines && el.value !== '') { tallAt.current = el.value.length; setTall(true) } }
    else if (!lines && el.value.length < tallAt.current - 4) { tallAt.current = null; setTall(false) }
  }
  useLayoutEffect(grow, [value, tall])
  // A narrower window or a face that lands late wraps the same words differently.
  useEffect(() => {
    const el = text.current
    if (el === null) return
    let width = el.clientWidth
    const seen = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; grow() } })
    seen.observe(el)
    void document.fonts?.ready.then(grow)
    return () => seen.disconnect()
  }, [])

  // With nothing to send the button puts you in the field: it is never dead, and never sends nothing.
  const send = (): void => { if (ready) onSend(); else text.current?.focus({ preventScroll: true }) }
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // Enter picks a word in a Japanese or Chinese keyboard: that is not a send.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter' && !event.shiftKey && !event.altKey) { event.preventDefault(); if (!event.repeat) send() }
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
  const drag = {
    onDragEnter: (event: DragEvent) => { if (files(event)) { event.preventDefault(); depth.current += 1; setOver(true) } },
    onDragOver: (event: DragEvent) => { if (files(event)) { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'copy' } },
    onDragLeave: (event: DragEvent) => { if (files(event)) { depth.current = Math.max(0, depth.current - 1); if (depth.current === 0) setOver(false) } },
    onDrop: (event: DragEvent) => {
      depth.current = 0; setOver(false)
      // Stopped here: the canvas behind opens a dropped file as a panel.
      if (files(event)) { event.preventDefault(); event.stopPropagation(); take(event.dataTransfer.files) }
    }
  }
  const orb = <LeadOrb size={52} energy={thinking || listening ? 1 : focused && value !== '' ? 0.35 : 0} awake={awake || focused} />

  return (
    <form
      className="z8-prompt" data-over={over || undefined} data-tall={tall || undefined} data-round={(!tall && attachments.length === 0) || undefined}
      data-lit={thinking || listening ? 'high' : focused ? 'on' : awake ? 'low' : undefined}
      onSubmit={(event) => { event.preventDefault(); send() }}
      onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}
      {...drag}
    >
      <span className="z8-prompt__glow" aria-hidden="true"><i /></span>
      <span className="z8-prompt__ring" aria-hidden="true"><i /></span>
      <div className="z8-prompt__paper">
        {attachments.length > 0 && (
          <ul className="z8-prompt__files" aria-label="Attached">
            {attachments.map((a) => (
              <li key={a.id} data-problem={a.problem !== undefined || undefined} title={a.name}>
                {a.kind === 'picture' ? <PictureGlyph /> : <FileGlyph />}
                <span>{a.name}{a.problem !== undefined && <em>{a.problem}</em>}</span>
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
          <textarea
            ref={text} rows={1} value={value} placeholder={placeholder} aria-label={placeholder} disabled={disabled} spellCheck
            onChange={(event) => onChange(event.target.value)} onKeyDown={onKey} onPaste={onPaste}
          />
          {onFiles !== undefined && (
            <>
              <input ref={picker} type="file" multiple hidden tabIndex={-1} onChange={(event) => { take(event.target.files); event.target.value = '' }} />
              <IconButton label="Attach a file" disabled={disabled} onClick={() => picker.current?.click()}><PlusGlyph /></IconButton>
            </>
          )}
          {onSpeak !== undefined && <IconButton label={listening ? 'Stop listening' : 'Speak'} on={listening} disabled={disabled} onClick={onSpeak}><VoiceGlyph /></IconButton>}
          {stopping ? <Button key="stop" big onClick={onStop}><StopGlyph />Stop</Button>
            : <Button key="send" type="submit" look="main" big disabled={disabled}>{sendLabel}</Button>}
        </div>
      </div>
      {over && <span className="z8-prompt__drop">Drop to attach</span>}
    </form>
  )
}
