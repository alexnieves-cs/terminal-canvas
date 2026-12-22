/* The printing agent both frame harnesses run in every panel
   (scripts/perf-stage1.cjs and scripts/bench-panels.cjs), in one place so the
   two time the same terminal output. */
'use strict'

/* One agent's terminal, deterministic from (seed, panel index): a burst of
   2–25 lines between OSC 133 prompt marks (A, B, C, then D with the exit
   code), a pause of 0.4–1.6 s, and about one turn in 25 an OSC 9
   notification. POSIX sh only, so the login shell does not matter (zsh,
   bash, dash). It stops by itself when its own file is gone, so a run that
   is killed leaves no loop printing into nothing. */
const AGENT_SH = `#!/bin/sh
seed=$1; me=$2
r=$(( (seed * 7919 + me * 104729 + 12345) % 2147483647 ))
n=0
while [ -f "$0" ]; do
  n=$((n + 1))
  printf '\\033]133;A\\007agent %s> \\033]133;B\\007' "$me"
  r=$(( (r * 1103515245 + 12345) % 2147483648 )); lines=$(( 2 + r % 24 ))
  printf 'turn %d, %d steps\\n\\033]133;C\\007' "$n" "$lines"
  i=0
  while [ $i -lt $lines ]; do
    r=$(( (r * 1103515245 + 12345) % 2147483648 ))
    set -- reading writing testing editing searching planning checking building
    shift $(( r % 8 ))
    printf '  %4d.%-3d %-9s src/module_%03d.ts  +%d -%d  %08x\\n' "$n" "$i" "$1" $(( r % 512 )) $(( r % 40 )) $(( r % 17 )) "$r"
    i=$((i + 1))
  done
  printf '\\033]133;D;0\\007'
  r=$(( (r * 1103515245 + 12345) % 2147483648 ))
  if [ $(( r % 25 )) -eq 0 ]; then printf '\\033]9;Agent %s: may I apply turn %d?\\007' "$me" "$n"; fi
  r=$(( (r * 1103515245 + 12345) % 2147483648 )); ms=$(( 400 + r % 1200 ))
  sleep $(( ms / 1000 )).$(( ms % 1000 / 100 ))$(( ms % 100 / 10 ))$(( ms % 10 ))
done
`

module.exports = { AGENT_SH }
