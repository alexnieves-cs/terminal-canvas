/**
 * M1004. What the practice agents build. Every story is one piece of work: what
 * its builder looks at and changes, how a second agent breaks it, the fix, and
 * what the third one says after reading it. Invented, like everything in the
 * demo's cast, and all of it is about one small recipes app.
 */
export interface Change { path: string; lines: string[]; isNew?: true }

export interface Story {
  id: string
  title: string
  detail: string
  done: string
  after?: string[]
  looks: string[]
  builds: Change[]
  said: string
  /** Asked before it goes on: how a room that asks shows what it asks. */
  asks?: { command: string; why: string }
  /** Absent: the breaker cannot break it. */
  broken?: { tried: string; finding: string; test: Change; fix: Change; fixed: string }
  read: string
}

export interface Goal { about: RegExp; why: string; stories: Story[] }

const CSV: Story = {
  id: 'csv', title: 'Write every recipe to a CSV file', done: 'A recipe with a comma in its name comes back the same',
  detail: 'Add exportRecipes(memberId). One row for each recipe, with its name, its ingredients and its steps.',
  looks: ['src/recipes/store.ts', 'src/recipes/types.ts'],
  builds: [
    { path: 'src/export/csv.ts', isNew: true, lines: ['@@ -0,0 +1,9 @@', '+import type { Recipe } from "../recipes/types"', '+', '+const row = (cells: string[]): string => cells.join(",")', '+', '+export function toCsv(recipes: Recipe[]): string {', '+  const head = row(["name", "ingredients", "steps"])', '+  const body = recipes.map((r) => row([r.name, r.ingredients.join("; "), r.steps.join("; ")]))', '+  return [head, ...body].join("\\n")', '+}'] },
    { path: 'src/recipes/store.ts', lines: ['@@ -31,3 +31,7 @@ export async function recipesOf(memberId: string) {', '   return db.recipes.where({ memberId })', ' }', ' ', '+export async function exportRecipes(memberId: string): Promise<string> {', '+  return toCsv(await recipesOf(memberId))', '+}'] }
  ],
  said: 'Every recipe a member has is written to one CSV file, a row for each.',
  broken: {
    tried: 'I will export a recipe called “Bread, my way”.',
    finding: 'A recipe with a comma in its name breaks into two columns. Export “Bread, my way” and open the file: everything after the name is one column off.',
    test: { path: 'tests/csv-commas.test.ts', isNew: true, lines: ['@@ -0,0 +1,5 @@', '+test("a comma in a name stays in the name", () => {', '+  const file = toCsv([{ name: "Bread, my way", ingredients: [], steps: [] }])', '+  expect(parse(file)[1][0]).toBe("Bread, my way")', '+})'] },
    fix: { path: 'src/export/csv.ts', isNew: true, lines: ['@@ -0,0 +1,11 @@', '+import type { Recipe } from "../recipes/types"', '+', '+// A cell is quoted when it holds a comma, a quote or a line break, and its own quotes are doubled.', '+const cell = (text: string): string => (/[",\\n]/.test(text) ? `"${text.replace(/"/g, \'""\')}"` : text)', '+const row = (cells: string[]): string => cells.map(cell).join(",")', '+', '+export function toCsv(recipes: Recipe[]): string {', '+  const head = row(["name", "ingredients", "steps"])', '+  const body = recipes.map((r) => row([r.name, r.ingredients.join("; "), r.steps.join("; ")]))', '+  return [head, ...body].join("\\n")', '+}'] },
    fixed: 'Cells were joined without being quoted. A cell with a comma, a quote or a line break is quoted now.'
  },
  read: 'It writes every recipe, quotes what needs quoting, and changes nothing else.'
}

const EXPORT_BUTTON: Story = {
  id: 'button', title: 'Put an Export button on the recipes page', after: ['csv'], done: 'Pressing it saves a file named with today’s date',
  detail: 'Call the export and save the file with the member’s name and the date.',
  looks: ['src/pages/Recipes.tsx', 'src/export/csv.ts'],
  builds: [{ path: 'src/pages/Recipes.tsx', lines: ['@@ -18,6 +18,12 @@ export function Recipes({ member }: Props) {', '   const recipes = useRecipes(member.id)', '+  const save = async () => {', '+    const day = new Date().toISOString().slice(0, 10)', '+    download(`${member.name} ${day}.csv`, await exportRecipes(member.id))', '+  }', '   return (', '     <Page title="Recipes">', '+      <Button onClick={save} disabled={recipes.length === 0}>Export</Button>'] }],
  said: 'There is an Export button on the recipes page. It is off when there is nothing to export.',
  read: 'The button calls the export that is already there, and it is off for a member with no recipes.'
}

const THEME: Story = {
  id: 'theme', title: 'Give every color a dark value', done: 'No page has a color written into it',
  detail: 'Move the colors of the pages into one file, with a light and a dark value for each.',
  looks: ['src/styles/base.css', 'src/pages/Settings.tsx'],
  builds: [{ path: 'src/styles/colors.css', isNew: true, lines: ['@@ -0,0 +1,10 @@', '+:root { --page: #fffdf8; --ink: #23201b; --line: #e6e0d4; }', '+', '+[data-theme="dark"] {', '+  --page: #171512;', '+  --ink: #f1ece2;', '+  --line: #35312a;', '+}'] }, { path: 'src/styles/base.css', lines: ['@@ -1,6 +1,6 @@', '-body { background: #fffdf8; color: #23201b; }', '-hr { border-color: #e6e0d4; }', '+@import "./colors.css";', '+body { background: var(--page); color: var(--ink); }', '+hr { border-color: var(--line); }'] }],
  said: 'Every color of the pages is in one file now, with a light and a dark value.',
  asks: { command: 'npm install --save-dev contrast-check', why: 'To measure that dark text can be read on every page' },
  read: 'The light pages look as they did, and every dark pair can be read.'
}

const SWITCH: Story = {
  id: 'switch', title: 'Add the switch to Settings', after: ['theme'], done: 'The choice is still there after a reload',
  detail: 'Light, dark, or the same as the system. Remember the choice.',
  looks: ['src/pages/Settings.tsx', 'src/lib/storage.ts'],
  builds: [{ path: 'src/pages/Settings.tsx', lines: ['@@ -9,4 +9,9 @@ export function Settings() {', '   const [theme, setTheme] = useStored("theme", "system")', '+  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])', '   return (', '     <Page title="Settings">', '+      <Choice label="Colors" value={theme} onChange={setTheme} options={["light", "dark", "system"]} />'] }],
  said: 'Settings has a choice of light, dark or the same as the system, and it is remembered.',
  broken: {
    tried: 'I will choose “system” on a computer that is dark.',
    finding: 'With “system” chosen on a dark computer the pages stay light, because no color is defined for a theme called “system”.',
    test: { path: 'tests/theme-system.test.tsx', isNew: true, lines: ['@@ -0,0 +1,5 @@', '+test("system follows a dark computer", () => {', '+  prefersDark(true)', '+  render(<Settings />)', '+  expect(document.documentElement.dataset.theme).toBe("dark")', '+})'] },
    fix: { path: 'src/pages/Settings.tsx', lines: ['@@ -9,4 +9,11 @@ export function Settings() {', '   const [theme, setTheme] = useStored("theme", "system")', '+  const dark = useMedia("(prefers-color-scheme: dark)")', '+  const shown = theme === "system" ? (dark ? "dark" : "light") : theme', '+  useEffect(() => { document.documentElement.dataset.theme = shown }, [shown])', '   return (', '     <Page title="Settings">', '+      <Choice label="Colors" value={theme} onChange={setTheme} options={["light", "dark", "system"]} />'] },
    fixed: '“System” was written to the page as a theme of its own. It is read from the computer now, and follows it when it changes.'
  },
  read: 'All three choices work, the choice is kept, and the page follows the computer when it should.'
}

const SEARCH: Story = {
  id: 'ingredients', title: 'Find a recipe by what is in it', done: 'Searching for “basil” finds every recipe that uses it',
  detail: 'Search the ingredients as well as the name. Names come first.',
  looks: ['src/search/query.ts', 'src/recipes/types.ts'],
  builds: [{ path: 'src/search/query.ts', lines: ['@@ -4,5 +4,9 @@ export function search(text: string, recipes: Recipe[]) {', '   const q = text.toLowerCase()', '-  return recipes.filter((r) => r.name.toLowerCase().includes(q))', '+  const named = recipes.filter((r) => r.name.toLowerCase().includes(q))', '+  const using = recipes.filter((r) => r.ingredients.some((i) => i.toLowerCase().includes(q)))', '+  return [...named, ...using]', ' }'] }],
  said: 'Search looks at the ingredients too. A recipe whose name matches comes first.',
  broken: {
    tried: 'I will search for “tomato” when a recipe is called Tomato soup.',
    finding: 'Tomato soup is listed twice when you search for “tomato”, once for its name and once for its ingredients.',
    test: { path: 'tests/search-once.test.ts', isNew: true, lines: ['@@ -0,0 +1,4 @@', '+test("a recipe is listed once", () => {', '+  const soup = { name: "Tomato soup", ingredients: ["tomato"], steps: [] }', '+  expect(search("tomato", [soup])).toHaveLength(1)', '+})'] },
    fix: { path: 'src/search/query.ts', lines: ['@@ -4,5 +4,9 @@ export function search(text: string, recipes: Recipe[]) {', '   const q = text.toLowerCase()', '-  return recipes.filter((r) => r.name.toLowerCase().includes(q))', '+  const named = recipes.filter((r) => r.name.toLowerCase().includes(q))', '+  const using = recipes.filter((r) => !named.includes(r) && r.ingredients.some((i) => i.toLowerCase().includes(q)))', '+  return [...named, ...using]', ' }'] },
    fixed: 'A recipe that matched both ways was added twice. Those already found by name are left out of the second list.'
  },
  read: 'It finds by ingredient, keeps names first, and lists each recipe once.'
}

const EMPTY: Story = {
  id: 'nothing', title: 'Say something useful when nothing is found', after: ['ingredients'], done: 'A search with no result offers the closest recipe',
  detail: 'Instead of an empty page, show the closest name and a way to clear the search.',
  looks: ['src/search/Results.tsx'],
  builds: [{ path: 'src/search/Results.tsx', lines: ['@@ -12,3 +12,10 @@ export function Results({ text, found, all, clear }: Props) {', '-  if (found.length === 0) return null', '+  if (found.length === 0) return (', '+    <Empty title={`Nothing with “${text}” in it`}>', '+      <p>Did you mean <b>{closest(text, all).name}</b>?</p>', '+      <Button onClick={clear}>Clear the search</Button>', '+    </Empty>', '+  )'] }],
  said: 'A search that finds nothing shows the closest recipe and a button that clears the search.',
  read: 'It is short, it offers a way on, and a search that does find something is not changed.'
}

const PHOTOS: Story = {
  id: 'photos', title: 'Load a recipe’s photo when it is about to be seen', done: 'Opening the page loads only the photos on the screen',
  detail: 'The recipes page loads every photo at once. Load each one as it comes near.',
  looks: ['src/recipes/Card.tsx', 'src/lib/images.ts'],
  builds: [{ path: 'src/recipes/Card.tsx', lines: ['@@ -14,3 +14,4 @@ export function Card({ recipe }: Props) {', '-      <img src={recipe.photo} alt={recipe.name} />', '+      <img src={small(recipe.photo)} alt={recipe.name}', '+        loading="lazy" decoding="async" width={320} height={240} />'] }],
  said: 'A photo loads as it comes near the screen, in the size it is shown at.',
  read: 'The page keeps its shape while photos arrive, and each still has its description.'
}

/** For a goal nobody wrote a story for: the steps are the same and the change is a small one. */
const any = (goal: string): Story => ({
  // Of its own for each sentence, or a second one in a room would be told as the first.
  id: `asked${[...goal].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`, title: [...goal.replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '')].slice(0, 70).join('').trim() || 'A small sample change', done: '', detail: goal,
  looks: ['src/App.tsx', 'src/recipes/store.ts'],
  builds: [{ path: 'src/practice.ts', isNew: true, lines: ['@@ -0,0 +1,4 @@', '+// A practice agent wrote this. It follows a script, so it did not read your request.', '+// In the app, a real agent writes the change here, in a folder of its own.', '+export const practice = (n: number): number => 100 / n', ' '] }],
  said: 'I wrote a small sample change. A practice agent follows a script, so it is not what you asked for.',
  broken: {
    tried: 'I will call it with zero.',
    finding: 'practice(0) answers Infinity, which no page can show.',
    test: { path: 'tests/practice-zero.test.ts', isNew: true, lines: ['@@ -0,0 +1,3 @@', '+test("zero has an answer", () => {', '+  expect(practice(0)).toBe(0)', '+})'] },
    fix: { path: 'src/practice.ts', isNew: true, lines: ['@@ -0,0 +1,4 @@', '+// A practice agent wrote this. It follows a script, so it did not read your request.', '+// In the app, a real agent writes the change here, in a folder of its own.', '+export const practice = (n: number): number => (n === 0 ? 0 : 100 / n)', ' '] },
    fixed: 'It divided by whatever it was given. Zero has an answer of its own now.'
  },
  read: 'It is a small sample change, and it does what its test says.'
})

export const GOALS: Goal[] = [
  { about: /\bexport\b.*\brecipes?\b/i, why: 'The file has to exist before a button can offer it, so the button waits', stories: [CSV, EXPORT_BUTTON] },
  { about: /\bdark (mode|theme)\b/i, why: 'The switch needs dark colors to switch to, so it waits for them', stories: [THEME, SWITCH] },
  { about: /\brecipes?\b.*\bingredients?\b/i, why: 'What is found comes first, and what to say when nothing is comes after', stories: [SEARCH, EMPTY] },
  { about: /\brecipe photos?\b.*\bfaster\b/i, why: 'This is one change, so it is one task', stories: [PHOTOS] }
]

export const goalFor = (words: string): Goal => GOALS.find((g) => g.about.test(words)) ?? { about: /$^/, why: 'Practice agents have no script for this. They will show how a room works with a small sample change, and not what you asked for', stories: [any(words)] }

export const IDEAS = ['Let members export their recipes', 'Add a dark mode to Settings']
