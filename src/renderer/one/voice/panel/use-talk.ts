import { useEffect, useMemo, useRef, useState } from 'react'
import type { QuickBridge } from '@shared/voice'
import { SPEECH_SECONDS } from '@shared/voice-speech'
import { openMic, type Mic } from './mic'

/** `open` is exactly while the microphone is. `writing`: it is closed, and the last words are being worked out. */
export type TalkStage = 'off' | 'opening' | 'open' | 'writing'
export interface TalkEnd { text: string; trouble?: string | undefined; fix?: 'model' | 'mic' | undefined; /** It was let go before the microphone was open. */ short?: true; /** It went on for as long as one may. */ long?: true | undefined }
export interface Talk {
  stage: TalkStage
  /** Which field the words go into. */
  into: string | null
  /** The minute is over, and nobody let go. */
  long: boolean
  start(into: string): void
  /** They let go. */
  stop(): void
  /** Nothing of it is kept. */
  drop(): void
}

interface Now { id: string; into: string; stage: TalkStage; mic?: Mic; let?: true; long?: true; timer?: ReturnType<typeof setTimeout> }

/**
 * M1262. ONE HOLD, from the press to the last word. The microphone is open only
 * between the two, and every way out of here closes it: letting go, a minute,
 * the panel going away, a microphone that is unplugged, an error.
 */
export function useTalk(bridge: QuickBridge, on: { words: (into: string, text: string) => void; end: (into: string, end: TalkEnd) => void }): Talk {
  const [shown, setShown] = useState<{ stage: TalkStage; into: string | null; long: boolean }>({ stage: 'off', into: null, long: false })
  const now = useRef<Now | null>(null)
  const count = useRef(0)
  /** This page's own, or words that are still being worked out for the page before it would end a new hold. */
  const [page] = useState(() => Math.random().toString(36).slice(2, 10))
  const latest = useRef(on)
  latest.current = on

  const acts = useMemo(() => {
    const go = (it: Now, stage: TalkStage): void => { it.stage = stage; setShown({ stage, into: it.into, long: it.long === true }) }
    const over = (it: Now): void => { clearTimeout(it.timer); void it.mic?.close(); if (now.current === it) { now.current = null; setShown({ stage: 'off', into: null, long: false }) } }
    const end = (it: Now, what: TalkEnd): void => { if (now.current !== it) return; over(it); latest.current.end(it.into, what) }
    const stop = (): void => {
      const it = now.current
      if (it === null || it.stage === 'writing') return
      if (it.stage === 'opening') { it.let = true; return }
      clearTimeout(it.timer)
      go(it, 'writing')
      void it.mic?.close().then(() => { if (now.current === it) bridge.done(it.id) })
    }
    const start = async (into: string): Promise<void> => {
      if (now.current !== null) return
      const it: Now = { id: `${page}-${count.current += 1}`, into, stage: 'opening' }
      now.current = it
      go(it, 'opening')
      const may = await bridge.listen(it.id).catch((e: unknown) => ({ ok: false as const, reason: e instanceof Error ? e.message : String(e) }))
      if (!may.ok) { end(it, { text: '', trouble: may.reason, fix: 'fix' in may ? may.fix : undefined }); return }
      // Put away, or let go, before it was known that it may: the microphone is not even opened.
      if (now.current !== it) { bridge.drop(it.id); return }
      if (it.let === true) { bridge.drop(it.id); end(it, { text: '', short: true }); return }
      try {
        const mic = await openMic((samples) => { if (now.current === it) bridge.sound(it.id, samples) }, () => { if (now.current === it) stop() })
        // Put away, or let go, while it was being opened.
        if (now.current !== it) { void mic.close(); return }
        it.mic = mic
        if (it.let === true) { bridge.drop(it.id); end(it, { text: '', short: true }); return }
        it.timer = setTimeout(() => { it.long = true; stop() }, SPEECH_SECONDS * 1000)
        go(it, 'open')
      } catch (e) {
        bridge.drop(it.id)
        end(it, { text: '', trouble: e instanceof Error ? e.message : String(e) })
      }
    }
    const drop = (): void => { const it = now.current; if (it === null) return; bridge.drop(it.id); over(it) }
    const heard = bridge.onHeard((h) => {
      const it = now.current
      if (it === null || it.id !== h.id) return
      if (h.trouble !== undefined) { end(it, { text: h.text, trouble: h.trouble }); return }
      latest.current.words(it.into, h.text)
      if (h.done) end(it, { text: h.text, long: it.long })
    })
    return { start: (into: string) => { void start(into) }, stop, drop, off: () => { heard(); drop() } }
  }, [bridge, page])
  useEffect(() => acts.off, [acts])
  return { ...shown, start: acts.start, stop: acts.stop, drop: acts.drop }
}
