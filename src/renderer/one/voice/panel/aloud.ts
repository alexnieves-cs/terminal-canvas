/** M1262. Reads something aloud with a voice that is on this Mac. Some of Chromium's voices are a service somewhere else: with none of this Mac's own, nothing is said. */
export function speak(text: string): void {
  const all = window.speechSynthesis
  all.cancel()
  const own = all.getVoices().filter((v) => v.localService && v.lang.toLowerCase().startsWith('en'))
  const voice = own.find((v) => v.default) ?? own[0]
  if (voice === undefined) return
  const said = new SpeechSynthesisUtterance(text)
  said.voice = voice
  said.lang = voice.lang
  all.speak(said)
}
export const hush = (): void => window.speechSynthesis.cancel()
/** The list comes late the first time it is asked for. */
export const readyToSpeak = (): void => { window.speechSynthesis.getVoices() }
