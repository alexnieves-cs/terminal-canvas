#!/usr/bin/env node
/* M877 (FB5). The feedback digest's checks live beside it, as the other repo
   automation's do (`--self-test`); this runs them in the plain tier so a pull
   request sees them, not only the Monday run. */
require('../.github/scripts/feedback-digest.cjs').selfTest()
