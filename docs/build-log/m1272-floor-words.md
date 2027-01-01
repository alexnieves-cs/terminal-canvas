# M1272: the floor says which rooms wait to be looked over, and calls an agent the same thing everywhere

**The headline.** A room nobody has looked over starts nothing until somebody looks. A floor of five such rooms still
said "Nothing needs you." It now says "5 rooms wait to be looked over." When something else needs you that comes first,
and the rooms are counted in the line under it.

**An agent's name.** The floor called an agent with no name by its folder ("shop"), the room called the same one "An
agent", and two agents in one repository had one name. `floor/agent-name.ts` is now the one place: the teammate's name,
or the panel's title, or the program and the folder ("Codex in shop"), with a number for the next one there. A number is
kept while the app runs, so closing the first does not rename the second (M407's rule).

**Not done.** The room, the lead, the screen, the proof and the sounds still read a name their own way: those files are
other lanes'. Each needs one line: `agentName(engine, agentId, panelId)` or `panelAgentName(engine, panelId)`.

Checks: `verify:one-floor` `facts.15`, `names.1`, `names.2`.
