/**
 * Stage 1 prototype (M704). The Airspace lens's ground: one city per git
 * repo (this one in the middle, its siblings in the parent folder around it),
 * one district per top folder, one tower per source file, sized by lines.
 * Read at build time from `git ls-files`; nothing leaves the machine.
 */
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const EXT = /\.(ts|tsx|js|cjs|mjs|py|rs|go|c|cpp|h|hpp|swift|kt|css|html|sh|glsl|frag|vert|java|cs|lua)$/

function squarify(items, x, y, w, h) {
  const worst = (row, s) => { const sum = row.reduce((a, b) => a + b, 0); return Math.max(...row.map((r) => Math.max((s * s * r) / (sum * sum), (sum * sum) / (s * s * r)))) }
  const out = []
  items = items.slice()
  while (items.length) {
    const short = Math.min(w, h)
    const row = [items.shift()]
    while (items.length && worst([...row.map((r) => r[1]), items[0][1]], short) <= worst(row.map((r) => r[1]), short)) row.push(items.shift())
    const s = row.reduce((a, r) => a + r[1], 0)
    if (w >= h) { const cw = s / h; let cy = y; for (const [k, a] of row) { const ch = a / cw; out.push([k, x, cy, cw, ch]); cy += ch } x += cw; w -= cw }
    else { const ch = s / w; let cx = x; for (const [k, a] of row) { const cw = a / ch; out.push([k, cx, y, cw, ch]); cx += cw } y += ch; h -= ch }
  }
  return out
}

function district(f) {
  const p = f.split('/')
  if (p.length === 1) return '(root)'
  if (['src', 'packages', 'apps', 'lib'].includes(p[0]) && p.length > 2) {
    if (p[0] === 'src' && p[1] === 'renderer' && p.length > 3 && ['canvas', 'shell', 'world', 'orchestration', 'palette'].includes(p[2])) return `renderer/${p[2]}`
    return p[0] === 'src' ? p[1] : `${p[0]}/${p[1]}`
  }
  return p[0]
}

function scan(repo) {
  let files
  try { files = execFileSync('git', ['-C', repo, 'ls-files'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n') } catch { return null }
  files = files.filter((f) => EXT.test(f) && !f.includes('node_modules/') && !f.startsWith('vendor'))
  const groups = {}
  for (const f of files) {
    let n
    try { n = Math.min(20000, fs.readFileSync(path.join(repo, f), 'utf8').split('\n').length) } catch { continue }
    ;(groups[district(f)] ??= []).push([f, n])
  }
  return groups
}

function city(groups, name, W, H, ox, oz, maxd, gap) {
  const order = Object.keys(groups).sort((a, b) => groups[b].reduce((s, f) => s + f[1], 0) - groups[a].reduce((s, f) => s + f[1], 0))
  if (order.length > maxd) { const other = []; for (const k of order.slice(maxd - 1)) { other.push(...groups[k]); delete groups[k] } groups.other = other }
  const tot = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.reduce((s, f) => s + Math.max(f[1], 20), 0)]))
  const T = Object.values(tot).reduce((a, b) => a + b, 0)
  const r3 = (v) => Math.round(v * 1000) / 1000
  const towers = []
  const districts = []
  for (const [k, x, y, w, h] of squarify(Object.keys(tot).map((k) => [k, (tot[k] / T) * W * H]).sort((a, b) => b[1] - a[1]), -W / 2, -H / 2, W, H)) {
    const fs_ = groups[k].slice().sort((a, b) => b[1] - a[1])
    districts.push({ name: k, x: r3(x + ox), z: r3(y + oz), w: r3(w), d: r3(h), files: fs_.length, lines: fs_.reduce((s, f) => s + f[1], 0) })
    const g = Math.min(gap, w * 0.2, h * 0.2)
    const A = fs_.reduce((s, f) => s + Math.max(f[1], 20), 0)
    const lines = Object.fromEntries(fs_)
    for (const [f, cx, cy, cw, ch] of squarify(fs_.map(([f, n]) => [f, (Math.max(n, 20) / A) * (w - 2 * g) * (h - 2 * g)]), x + g, y + g, w - 2 * g, h - 2 * g)) {
      const pad = Math.min(cw, ch) * 0.2
      towers.push({ p: f, n: lines[f], x: r3(cx + cw / 2 + ox), z: r3(cy + ch / 2 + oz), w: r3(Math.max(cw - 2 * pad, 0.05)), d: r3(Math.max(ch - 2 * pad, 0.05)) })
    }
  }
  return { name, ox, oz, W, H, files: towers.length, lines: districts.reduce((s, d) => s + d.lines, 0), districts, towers }
}

/** The world for `root` (this repo) and up to 6 sibling repos. */
function buildWorld(root) {
  const main = scan(root)
  const name = path.basename(root)
  const cities = [city(main, name, 68, 46, 0, 0, 10, 1.8)]
  const base = cities[0].lines || 1
  const parent = path.dirname(root)
  const sibs = fs.readdirSync(parent).filter((d) => d !== name && fs.existsSync(path.join(parent, d, '.git'))).sort().slice(0, 6)
  const ring = [[-88, -100], [86, -110], [-84, -30], [90, -38], [-22, -150], [32, -162]]
  sibs.forEach((d, i) => {
    const g = scan(path.join(parent, d))
    if (!g || !Object.keys(g).length) return
    const lines = Object.values(g).flat().reduce((s, f) => s + f[1], 0)
    const s = Math.max(Math.sqrt(lines / base), 0.22)
    cities.push(city(g, d, 68 * s, 46 * s, ring[i][0], ring[i][1], 8, 1.4))
  })
  return { cities }
}

module.exports = { buildWorld }
