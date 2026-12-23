/* Sample data. Fernhill is a made-up recipe company. */
const HUES = ['#F0654F', '#2F7BF6', '#FFB02E', '#17A673', '#8B5CF6', '#F0609A', '#0AA5C9', '#5E6AD2']
const A = (n, tool, hue, face, screen) => ({ n, tool, hue, face, screen, state: 'work', line: '', p: Math.random() })
const ROOMS = [
  { id: 'web', n: 'Web app', goal: 'Members can take their recipes with them', rules: ['A failing test first, then the fix', 'Copy changes merge on their own'],
    agents: [A('Ada', 'Claude Code', 0, 0, 'code'), A('Bram', 'Codex', 1, 1, 'test'), A('Cleo', 'Claude Code', 2, 2, 'web'), A('Dov', 'Gemini', 3, 3, 'diff')],
    todo: ['Remember the last filter', 'Print view for recipes', 'Empty search says what to try'], cards: ['Export recipes to CSV', 'Search that forgives typos', 'Faster first load', 'Keyboard path through the editor'] },
  { id: 'pay', n: 'Payments', goal: 'No charge is ever taken twice', rules: ['Money code always waits for you', 'Every retry carries a key'],
    agents: [A('Edda', 'Claude Code', 4, 1, 'code'), A('Finn', 'Codex', 5, 0, 'test'), A('Gala', 'Claude Code', 6, 3, 'diff')],
    todo: ['Receipts in Spanish', 'Tax for Canada'], cards: ['Stop the double charge on retry', 'Refund from the order page', 'Ledger check every night'] },
  { id: 'mob', n: 'Mobile', goal: 'The app opens in under a second', rules: ['Try it on the smallest phone', 'No new permissions without a reason'],
    agents: [A('Hugo', 'Claude Code', 7, 2, 'web'), A('Iris', 'Codex', 0, 3, 'code'), A('Joan', 'Gemini', 1, 1, 'test')],
    todo: ['Offline shopping list', 'Larger text everywhere'], cards: ['Crash on the third screen', 'Photos upload in the background', 'Cook mode keeps the screen on'] },
  { id: 'api', n: 'Search API', goal: 'Answers in 80 milliseconds', rules: ['Measure before and after', 'No new service without a yes'],
    agents: [A('Kit', 'Claude Code', 2, 0, 'test'), A('Lena', 'Codex', 3, 2, 'code'), A('Milo', 'Claude Code', 4, 1, 'diff'), A('Nora', 'Claude Code', 5, 3, 'code')],
    todo: ['Synonyms for herbs', 'Cache the popular hundred'], cards: ['Index only what changed', 'Rank by season', 'Rate limits per key', 'Drop the old endpoint'] },
  { id: 'inf', n: 'Infrastructure', goal: 'Anyone can roll back in a minute', rules: ['Nothing touches production alone', 'Never on a Friday night'],
    agents: [A('Otto', 'Codex', 6, 2, 'test'), A('Pia', 'Claude Code', 7, 0, 'code'), A('Remy', 'Claude Code', 1, 3, 'diff')],
    todo: ['Shorter build', 'Alert that says what to do'], cards: ['One command rollback', 'Backups that prove themselves', 'Certificates renew early'] },
  { id: 'doc', n: 'Docs and release', goal: 'Every release explains itself', rules: ['Docs merge when links pass', 'Plain words, no jargon'],
    agents: [A('Sol', 'Claude Code', 3, 1, 'web'), A('Tess', 'Gemini', 2, 0, 'diff'), A('Uma', 'Claude Code', 0, 2, 'code')],
    todo: ['Upgrade guide', 'Changelog in the app'], cards: ['Guide for the CSV export', 'Release notes for 4.2', 'Fix the broken links'] }
]
const WIRES = [['pay', 'web'], ['api', 'web'], ['api', 'mob'], ['web', 'doc'], ['inf', 'pay']]
const COLS = [['todo', 'To do'], ['work', 'Working'], ['check', 'Checking'], ['you', 'Needs you'], ['done', 'Accepted']]
const DOING = ['Reading the code', 'Writing the test first', 'Watching it fail', 'Writing the change', 'Running it in the app', 'Tidying up']
const CODE = [`import { recipes } from './recipes'`, `import { toCsv, COLUMNS } from './csv'`, ``, `export async function exportRecipes(memberId: string) {`, `  const rows = await recipes.listFor(memberId)`, `  if (rows.length === 0) return toCsv(COLUMNS, [])`, ``, `  // names with commas stay in one cell`, `  return toCsv(COLUMNS, rows.map((r) => ({`, `    name: r.name,`, `    serves: r.serves,`, `    minutes: r.prep + r.cook,`, `    ingredients: r.ingredients.join('; ')`, `  })))`, `}`]
const TESTS = ['exports every recipe a member owns', 'keeps a comma inside one cell', 'writes the header for an empty list', 'refuses another member\'s recipes', 'streams ten thousand rows', 'names the file by date', 'survives a dropped connection', 'opens in Numbers and Excel']
const DIFF = [[' ', 'export async function charge(order: Order) {'], ['-', '  return stripe.charge(order.total)'], ['+', '  const key = `order-${order.id}`'], ['+', '  const seen = await ledger.find(key)'], ['+', '  if (seen) return seen'], ['+', '  return stripe.charge(order.total, { key })'], [' ', '}']]
const FUEL = [['Claude', 62], ['ChatGPT', 81], ['Gemini', 90]]
