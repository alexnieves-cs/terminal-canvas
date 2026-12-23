/* What agents say to each other when work changes hands. Sample lines. */
const SAY = {
  build: ['Built. Try to break it.', 'Done on my side. Be hard on it.', 'It works for me, so please prove me wrong.'],
  fail: ['Two clicks in a row run it twice. Back to you.', 'It breaks when the connection drops halfway. Back to you.', 'An empty list crashes it. Back to you.', 'It ignores larger text. Back to you.'],
  fix: ['Fixed, and I wrote a test for it. Again, please.', 'You were right. Fixed at the cause this time.'],
  pass: ['I could not break it. Read it cold, I will not say how it works.', '38 checks pass. You have not seen it, so you read it.'],
  rule: ['Reads clean and fits the rule here, so I merged it.', 'Clean. Nothing risky in it, so it is in.'],
  you: ['This one is yours to decide. I am bringing it over.', 'Reads clean. It needs your yes.'],
  found: ['Saw this on the way past, so I added it to the plan.', 'Nobody asked for this, but it will bite us. Added.'],
  help: ['This splits in two. I started a helper.', 'Reading the tests in parallel with two helpers.']
}
const FOUND = { web: ['Export button is hidden on small screens', 'Typing lags on long recipes'], pay: ['Refund email shows the old total', 'Retry log grows without limit'], mob: ['Photo picker leaks memory', 'Back button skips a step'], api: ['Slow query on empty search', 'Two keys share one limit'], inf: ['Staging disk is nearly full', 'Backup alert goes to nobody'], doc: ['Guide shows an old menu', 'Three examples no longer run'] }
const BUILDING = ['Reading how this works today', 'Writing down what should happen', 'Watching my test fail first', 'Making the change', 'Trying it myself', 'Tidying up before I hand it over']
const FIXING = ['Seeing it fail for myself', 'Finding the cause', 'Fixing the cause', 'Adding a test so it stays fixed', 'Running it once more', 'Ready to hand back']
const SPARE = ['Vera', 'Wim', 'Xandra', 'Yuri', 'Zara', 'Abel', 'Bea', 'Cas', 'Dina', 'Emil']
const AUTO = ['Ask me', 'Ask if risky', 'Go ahead']
const CODE2 = [`import { ledger } from './ledger'`, ``, `export async function refund(order: Order, item: Item) {`, `  const key = \`refund-\${order.id}-\${item.id}\``, `  const seen = await ledger.find(key)`, `  if (seen) return seen`, ``, `  // the ledger first, so a crash never pays twice`, `  await ledger.open(key, item.price)`, `  const done = await bank.send(item.price, { key })`, `  return ledger.close(key, done)`, `}`]
