# M753: The Resume card's outcome, from every source

M752 dropped "Last outcome: not started" when the session registry said it, but the live demo's
first card still showed it. That task has no lane yet, and the lane's handoff reads "not started"
too (`review-readiness` `no-lane`), so the summary fell through to that word instead. Now none of
the three sources (a retained run, the session, the lane) is taken as an outcome when it says
"not started" or "not recorded". A real word from any of them still wins, and with none the line
is left out. The board state fills it only when there is no source at all. `resume.unstarted.1`.
