import { useEffect, useState, type JSX } from 'react'
import { Button } from '@renderer/eight'
import { SPEECH_MODEL, SPEECH_SIZE, type ModelAct, type SpeechModel } from '@shared/voice-speech'
import { Line, SwitchLine } from '../settings/parts'
import { useSetting } from '../settings/use-setting'

/** M1262. Talking in the menu bar panel: what is on this Mac for it, and reading aloud. */
export function VoiceSettings(): JSX.Element {
  const [model, setModel] = useState<SpeechModel | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const aloud = useSetting<boolean>('voice.aloud')
  const act = (what: ModelAct): void => { window.canvas.voice.model(what).then((m) => { setModel(m); setProblem(null) }, (e: unknown) => setProblem(e instanceof Error ? e.message : String(e))) }
  // The panel can start or stop it too, and it is only looked at while this is open.
  useEffect(() => { act('look'); const timer = setInterval(() => act('look'), 700); return () => clearInterval(timer) }, [])
  const words = model === null ? 'Looking'
    : model.state === 'ready' ? `The speech model is on this Mac, ${SPEECH_SIZE}. Hold Space or the microphone in the menu bar panel. English only`
      : model.state === 'getting' ? `Getting the speech model, ${Math.round(model.got / 1e6)} of ${Math.round(model.of / 1e6)} MB`
        : `Your speech is turned into text on this Mac, and no sound leaves it. That needs ${SPEECH_SIZE} from ${SPEECH_MODEL.host} once. macOS asks for the microphone, and may ask again after an update, because the app is not signed yet`
  return (
    <>
      <Line title="Talk in the menu bar panel" words={words} problem={problem ?? (model?.state === 'failed' ? `The speech model did not come. ${model.reason}` : null)}>
        {model?.state === 'ready' ? <Button onClick={() => act('remove')}>Remove it</Button>
          : model?.state === 'getting' ? <Button onClick={() => act('stop')}>Stop</Button>
            : <Button disabled={model === null} onClick={() => act('get')}>{model?.state === 'failed' ? 'Try again' : `Download ${SPEECH_SIZE}`}</Button>}
      </Line>
      <SwitchLine title="Read the lead’s answers aloud" words="What you ask in the menu bar panel is also answered by a voice of this Mac" on={aloud.value} onChange={aloud.set} problem={aloud.problem} />
    </>
  )
}
