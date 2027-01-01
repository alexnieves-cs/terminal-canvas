import type { JSX } from 'react'
import { Button } from '@renderer/eight'
import { SPEECH_MODEL, SPEECH_SIZE, type SpeechModel, type VoiceAct } from '@shared/voice-speech'

/** M1262. What talking needs, said before anything is fetched. */
export function Setup({ model, onAct, onClose }: { model: SpeechModel; onAct: (act: VoiceAct) => void; onClose: () => void }): JSX.Element {
  const mb = (n: number): number => Math.round(n / 1e6)
  return (
    <section className="quick__setup" aria-labelledby="quick-setup">
      <h2 id="quick-setup">Talk instead of typing</h2>
      {model.state === 'ready' ? <p role="status">It is ready. Hold Space or the microphone, and talk. English only for now. The first time, macOS asks whether the app may use the microphone</p>
        : model.state === 'getting' ? (
          <>
            <p role="status">Getting the speech model. You can go on typing meanwhile</p>
            <progress max={model.of} value={model.got} aria-label="Speech model" />
            <small>{`${mb(model.got)} of ${mb(model.of)} MB`}</small>
          </>
        ) : (
          <>
            {model.state === 'failed' && <p className="quick__not" role="alert">{`The speech model did not come. ${model.reason}`}</p>}
            <p>{`Your speech is turned into text on this Mac. No sound leaves it and none is kept. For that it needs a speech model once: ${SPEECH_SIZE} from ${SPEECH_MODEL.host}. It understands English.`}</p>
            <p>macOS asks for the microphone the first time. The app is not signed yet, so it may ask again after an update.</p>
          </>
        )}
      <div className="quick__acts">
        {model.state === 'ready' ? <Button look="main" onClick={onClose}>Done</Button>
          : model.state === 'getting' ? <><Button onClick={() => onAct('stop')}>Stop</Button><Button look="quiet" onClick={onClose}>Hide this</Button></>
            : <><Button look="main" onClick={() => onAct('get')}>{model.state === 'failed' ? 'Try again' : `Download ${SPEECH_SIZE}`}</Button><Button onClick={onClose}>Not now</Button></>}
      </div>
    </section>
  )
}
