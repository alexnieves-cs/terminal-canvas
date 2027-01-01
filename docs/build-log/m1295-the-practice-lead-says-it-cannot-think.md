# M1295: in the practice room, a question for the lead gets an honest answer

*Lane YF, 2026-12-24. Behind `labs.oneZoom`.*

M1232 lets you ask the lead in the bar. The practice room did not play that door (`lead.answer`), so a question the record
cannot answer ended in "This runs in the app. The browser demo has no Mac behind it." Now it says that these agents follow
a script, and offers three questions that the record does answer. It does not make an answer up: that would look like a real one.

`verify-practice-room` now reads the doors the new window names (`window.canvas.<part>.<door>`, or taken out of a part in one line) and
goes red when the practice room plays that part and not that door. It found two that stopping everybody uses, `terminate` and
`cancelQueued`, and they are played now (`practice.stop.1`: what waited behind a stopped turn does not start after it). **It does not see** a part that is handed on whole, a door used outside `src/renderer/one`, or a
part the practice room does not play at all: that one still answers with the browser demo's own words.
