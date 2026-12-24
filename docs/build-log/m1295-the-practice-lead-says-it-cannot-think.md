# M1295: in the practice room, a question for the lead gets an honest answer

*Lane YF, 2026-12-24. Behind `labs.oneZoom`.*

M1232 lets you ask the lead in the bar. The practice room did not play that door (`lead.answer`), so a question the record
cannot answer ended in "This runs in the app. The browser demo has no Mac behind it." Now it says that these agents follow
a script, and offers three questions that the record does answer. It does not make an answer up: that would look like a real one.

`verify-practice-room` now reads every `window.canvas.<part>.<door>` the new window uses, and goes red when the practice room
plays that part and not that door. A lane that adds a door to a part it plays finds out there. A part it does not play at all still
answers with the browser demo's own words, and the check does not see that.
