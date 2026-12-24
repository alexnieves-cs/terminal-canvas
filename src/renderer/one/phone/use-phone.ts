import { useCallback, useEffect, useState } from 'react'
import { PHONE_OFF, type PhoneAct, type PhoneView } from '@shared/phone-door'

/** Main's own word on the door, and the one way to change it. Nothing is assumed here: what shows is what main last said. */
export function usePhone(): { view: PhoneView | null; busy: PhoneAct['act'] | null; wrong: string | null; act: (a: PhoneAct) => Promise<void> } {
  const [view, setView] = useState<PhoneView | null>(null)
  const [busy, setBusy] = useState<PhoneAct['act'] | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)
  useEffect(() => {
    let here = true
    const read = (): void => { window.canvas.phone.view().then((v) => { if (here) setView(v) }, () => { if (here) setView((v) => v ?? PHONE_OFF) }) }
    read()
    const off = window.canvas.phone.onChanged(read)
    // A visit does not announce itself, so "last here" is asked for.
    const timer = setInterval(read, 20_000)
    return () => { here = false; off(); clearInterval(timer) }
  }, [])
  const act = useCallback(async (a: PhoneAct): Promise<void> => {
    setBusy(a.act)
    setWrong(null)
    try {
      const r = await window.canvas.phone.act(a)
      setView(r.view)
      if (!r.ok) setWrong(r.reason)
    } catch { setWrong('The app did not answer. Try again.') }
    setBusy(null)
  }, [])
  return { view, busy, wrong, act }
}
