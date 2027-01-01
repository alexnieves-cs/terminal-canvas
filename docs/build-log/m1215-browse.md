# M1215: what an agent did in its browser is a step of the slider

Lane YR. Each page an agent opened, and each thing it pressed or typed there, is a stop on the proof's slider, with the picture
the app took right after. Press the picture to see it larger. Nothing of it shows until #341 (M1201) writes the rows.

- **The rows are main's** (`actRow`, M1201, lane YB): what was done is told by the app that saw it, never by the agent.
  `one/proof/browse.ts` reads them. Each agent's browser is one run of the record (`browser:<panelId>`), so it is asked for
  by that run and the 200 rows the record gives at once hold nothing else. When the work began before the oldest of them, or
  the whole record was cut since then (it leaves a gap row), the last stop says that there may have been more.
- **Once each.** The same press is also in the conversation, as `tc browser click e1` or as the MCP tool. The two are one step
  when the answer holds the words main wrote down (`answers`), and never by their order, because several
  can be answered at once: the app's words on top, what the agent was told below. A shell line that
  does more than ask the browser stays a command of its own, and so does an answer that fits no row. A press that main stopped
  after it was done can have two rows, and is two steps then.
- **A refusal is never told as done.** Main writes "Tried to open" and the reason, and the step says "and was refused or stopped".
  Not "could not": a press the page never settled after did happen. Only main's "Tried to" makes it a refusal, because an address
  with a secret taken out of it has spaces in it and is no address by its shape.
- **Reading a page leaves no row**, so that step comes from the conversation. Scrolling, waiting and asking a person leave none either: from
  a shell they are commands, and through the MCP server they are not shown.
- **The picture passes no scrubber.** A scrubber reads text and not pixels. It is shown in this window only, through `image.read`,
  and the proof file does not hold it. All of the text goes through `safe` or `quoted`, and an address is text, never a link.
- Main keeps the newest 200 pictures of each browser it opens. For an older one the step says that it is no longer there.

Look at it at `/one-proof/?scene=browser` in `npm run dev:web`. Checks: `scripts/verify-one-replay-browse.cjs`.
