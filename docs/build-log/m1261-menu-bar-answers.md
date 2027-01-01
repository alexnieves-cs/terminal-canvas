# M1261: ask the lead, and answer what waits, from the menu bar panel

Behind `labs.oneZoom`. The panel of M1260 could start work and send you to the app. Now a question is answered in it, and finished
work or an agent's request is read and answered in it, with the app's window hidden or behind other apps.

- **A question** goes the way it goes from the prompt bar (`sayToLead`, M1232). The answer is sentences, and each card under it opens the thing it is about.
- **What waits** is read through `state.decide.for('the menu bar', …)` (M1210): what changed, which checks ran, who did what, what was asked. Under it are only the answers that may be given from here.
- **Send back** asks for a sentence. **Accept** and **Allow once** always take a press, and never have the keyboard by themselves.

## Decisions worth knowing

- **Main answers, not the window.** `look` and `decide` never reach the app's page as the panel's asks: main takes them to the one door, so the panel has no second way to accept.
- **What was read is closed after any no.** A key is good for one answer about one version. The words you typed are kept for when you open it again.
- **Opening the panel again closes what was read,** unless an answer to it is on its way. It may have moved, and its key runs out after ten minutes.
- **One thing is read at a time.** The rest of the panel steps aside, so the answers fit on the screen under the proof.
- **A question needs no repository.** With none known the panel used to hand every sentence to the app. Now the app's window reads it first, and comes forward only when it is work.
- **The word on the button is a guess, and it is kept to.** The panel does not know the names of your agents, so the app's window reads the sentence again. Work that was sent with Ask starts nothing: it comes back, and the button says Start.
- **An answer that arrives leaves the keyboard where you type.** You can be typing about the next thing by then. It used to send the keyboard to the top field, where the rest of a Send back sentence and Enter would have started work.
- **What stops waiting closes by itself.** With a sentence begun it stays, says that it changed and cannot be sent, so the next letters do not land in the top field.
- **A command is allowed only once its end was on the screen.** The end can be the part that matters. So the last answer steps aside while something is read.
- **An app that loads again is not waited for.** The panel says to look there, because an accept can have gone through.
- **A new file has no line counts until it is committed,** and the panel says that and not "0 added".

## What it does not do

- Answer a plan an agent made, a question or a sign-in: those open in the app, as the door has it.
- Accept work with anything unproven. It says what is missing, and the app is where that is decided.
- Show an agent in no room one by one. "Bo needs you, outside any room" still opens the app.
- Show what a run printed. That card opens the proof the run is on.

Checks: `verify-one-voice-answers.cjs` (the built app over a real repository, then the page by itself) and `verify-one-voice.cjs`.
