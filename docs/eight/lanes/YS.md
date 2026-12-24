# YS: Speed (M1270–M1279)

Thirty agents writing at once, and the zoom still feels like glass. You also keep the window's frame, the floor and the camera.

**First pull request: the measure.** One script that runs the new window in the built app with thirty busy agents (terminals and chats) and reports, for
rest, pan, zoom, pinch and a flight between levels: the typical frame, the slowest 1 in 20, the longest, and what the time went on. Run it on the Mac runner,
and write the numbers down before you change anything.

**Done when**
- **On the Mac runner with thirty busy agents: no missed frame in 95 of 100** (under 20 ms: the runner's own clock wobbles, 18.7 ms at rest today) at rest and in every movement,
  and none over 50 ms.
- What was known when this wave began: a typical frame is 16.7 ms already, in some rounds one in twenty takes 33 ms, single frames of a flight take 50 to 185 ms,
  and `useCollisionRadar` makes the covered canvas render about thirty times a second while agents write.
- The covered canvas costs nothing that is not needed. What it draws while nobody can see it goes.
- An agent nobody is looking at costs nothing. A small one costs a picture now and then.
- Opening the app to a floor with ten rooms takes under a second after the window appears.
- Every lane can see its own cost: a check that goes red when a part of the new window gets clearly slower, that gives the same answer in ten runs out of ten on the Mac.

**Watch for**
- Eleven lanes add things while you work. Measure `dev` every day and tell the lane that made it slower, with the number.
- Not done from wave 1, now yours: the lists in [m1101](../../build-log/m1101-the-floor.md) and [m1102](../../build-log/m1102-one-camera.md), `zoom.still.2` should also need the fade to last at
  least 100 ms, and `one.gone.1` can fail by chance when frames come more than 200 ms apart.
- YD needs a card to be able to take a pinch before the camera does. Agree on it in your first hours.
- If the light on the ground is what costs, make it simpler before you make it slower. Agree on it with YL.
