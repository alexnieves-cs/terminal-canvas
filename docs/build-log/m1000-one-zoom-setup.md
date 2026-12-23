# M1000: the One zoom run is set up

The [run book](../eight/RUN.md), a brief for each of the five wave 0 lanes, an outline of wave 1, the
prototype the design is judged against, and an ownership map of its own.

The edit hook reads the new map first and alone. The older maps still name about thirty finished lanes, and
adding new lanes to them would have meant moving most of their files by hand. `verify:meta` `eight.own.1`
checks that no two lanes claim a file and that each has a brief and a milestone range.

No app code changed. Tested: the hook allowed an owner and refused another lane, the lead's files and an
unknown lane; a finished lane's old rules still hold.
