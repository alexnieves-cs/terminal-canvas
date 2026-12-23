# M1101: the floor of the One zoom window shows every room, who is in it, what each is doing and what waits for you

Each room is one card on the ground. It says the room's name and goal, its agents, how much is accepted, and one line:
what waits for you first, or the last thing that happened.

## How it works

- **Nothing on it is worked out twice, and nothing is a guess** (`one/floor/facts.ts`, pure). An agent's STATE is its
  panel's (`panel-state.ts`). Its WORK is the room's record of who holds what. They are said as two facts, so an agent
  that holds a task and is asleep says both. An agent or a task that is gone is said to be gone.
- **What waits for you is `waitingFor`**, with the room lane's `roomFacts`, so the floor and the room cannot count
  differently. **An agent whose own panel says it needs you counts too**, though the room has no record of what it asks:
  without that the headline said "Nothing needs you" over an amber face. So does one in no room at all, by name.
- **"Building X" is said only of an agent at work.** One that holds X and is idle is "idle, has X".
- **No name or word beside a face is ever cut off.** Few agents in a tall card get a row each; more get their state in one
  word; past that a card shows faces, and the list for a screen reader still has it all.
- It is worked out again at most five times a second, whatever the conversations write.
- **An agent crossing** is seen by comparing two looks at the rooms. It flies from where it was last drawn, and its
  seat in the other room stays empty until it lands. Its outline stays at home while it is on loan.
- **The light on the ground comes from the agents**, at the edge of each card and dimmer the more there are: thirty at
  full strength made the headline hard to read.
- **For a screen reader** a card is one button with one sentence, and beside it a plain list of the agents. A list
  inside a button is read as one run of words. **With the keyboard** Tab stops at one card and the arrows walk them.
- With more rooms than fit the floor scrolls, and a card reached by keyboard is brought clear of the prompt bar.

## What it does not do

- A card shows an agent's work only where the names fit. With more agents it shows faces with their state rings. The list for a
  screen reader always has both.
- An agent that has crossed while the floor was not on screen is simply where it is now.
- It says what an agent holds from the room's record. A panel doing something nobody gave it is only "working".

## Tested

`verify:one-floor` (plain): the facts and the layout. `verify:one-floor-zoom` (Electron, the real app): what the cards
and the list say with eight real panels and the real runner. An agent's work in that list is checked in the plain suite. `verify:one-floor-page` (Electron, a page of its own): crossing, twenty rooms.
Not tested: VoiceOver, or a real Mac by hand.
