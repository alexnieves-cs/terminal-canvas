import { useEffect, useRef, useState, type JSX } from 'react'
import { paintOrb } from './orb'
import { useStill } from './environment'
import './lead-orb.css'

export interface LeadOrbProps {
  size?: number
  /** 0..1: how hard it is thinking or listening. It swells and quickens. */
  energy?: number
  /** Somebody is at work. False, it comes to rest and stops drawing. */
  awake?: boolean
}

/** The lead. Always decoration: whatever holds it says who it is. */
export function LeadOrb({ size = 58, energy = 0, awake = true }: LeadOrbProps): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [flat, setFlat] = useState(false)
  const still = useStill()
  const now = useRef({ energy, awake })
  const kick = useRef<() => void>(() => {})
  now.current = { energy, awake }
  const px = Math.round(size * Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1))

  useEffect(() => {
    const el = canvas.current
    if (el === null) return
    let raf = 0, last = 0, clock = 1, amp = now.current.energy, pace = 0, drawn = 0
    const frame = (at: number): void => {
      raf = 0
      if (document.hidden) { last = 0; return }
      const dt = last === 0 ? 0 : Math.min(0.1, (at - last) / 1000)
      last = at
      const want = now.current
      const speed = still ? 0 : want.energy > 0 ? 1 : want.awake ? 0.7 : 0
      amp = still ? 0 : amp + (want.energy - amp) * (1 - Math.exp(-dt * 5))
      pace = still ? 0 : pace + (speed - pace) * (1 - Math.exp(-dt * 2.5))
      clock += dt * pace * (1 + amp * 2.6)
      // At rest a slow drift looks the same at half the frames.
      if (amp > 0.05 || at - drawn > 30 || drawn === 0) { drawn = at; if (!paintOrb(el, clock, amp)) { setFlat(true); return } }
      if (speed > 0 || pace > 0.01 || Math.abs(want.energy - amp) > 0.01 && !still) raf = requestAnimationFrame(frame)
      else last = 0
    }
    const wake = (): void => { if (raf === 0) raf = requestAnimationFrame(frame) }
    kick.current = wake
    if (!paintOrb(el, clock, amp)) { setFlat(true); return }
    wake()
    document.addEventListener('visibilitychange', wake)
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', wake); kick.current = () => {} }
  }, [still, px])
  useEffect(() => { kick.current() }, [energy, awake])

  return <span className="z8-orb" data-flat={flat || undefined} style={{ width: size, height: size }} aria-hidden="true"><canvas ref={canvas} width={px} height={px} /></span>
}
