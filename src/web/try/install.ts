import shapes from 'virtual:tc-door-shapes'
import { createDemoBridge } from '../fake-bridge'
import { createPractice } from './practice'
import { IDEAS } from './stories'
import './try.css'

const HOME = '/Users/you'
// What the lead kept is about rooms that ended with the last visit.
try { for (const key of Object.keys(window.localStorage)) if (key.startsWith('tc-lead:')) window.localStorage.removeItem(key) } catch { /* nothing kept, nothing to clear */ }

/** `?first`: nothing is here yet, to look at the first ten minutes. `&pace=` is for the check that drives it. */
const ask = new URLSearchParams(location.search)
const practice = createPractice({ home: HOME, empty: ask.has('first'), pace: Number(ask.get('pace')) || 1 })
const demo = createDemoBridge({ cast: { workspace: 'Practice', tasks: [] }, shapes, notice: () => {}, home: HOME, appVersion: __TC_VERSION__, over: practice.doors, canvas: practice.canvas })
window.canvas = demo.bridge
void demo.bridge.settings.set('labs.oneZoom', true)

/** Says what this is, and offers a sentence to begin with. Out of the way once you have begun. */
const note = document.createElement('details')
note.className = 'tc-try'
note.open = window.innerWidth > 760
note.innerHTML = '<summary>Practice copy</summary><p>The agents follow a script, and nothing runs on your computer. The rest is the app. Try one of these, or say something of your own:</p>'
for (const idea of IDEAS) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = idea
  b.addEventListener('click', () => {
    const field = document.querySelector<HTMLTextAreaElement>('.one .lead textarea')
    if (field === null) return
    field.focus()
    // As typing does it, so it reaches React and can be taken back with Undo.
    field.select()
    document.execCommand('insertText', false, idea)
    note.open = false
  })
  note.append(b)
}
// Your own sentence is begun with Enter, and the plan opens where the note lies.
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target instanceof Element && e.target.closest('.z8-prompt') !== null) note.open = false }, true)
document.addEventListener('pointerdown', (e) => { if (!note.contains(e.target as Node)) note.open = false }, true)
document.body.append(note)
