{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)]
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const stage = $('#stage'), world = $('#world'), root = document.documentElement
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }
const TONE = { fail: 'var(--fail)', work: 'var(--work)', check: 'var(--check)', need: 'var(--need)', done: 'var(--done)', idle: 'transparent' }
const RGB = { work: [.18, .50, 1.], check: [.56, .36, 1.], need: [1., .68, .12], idle: [.6, .66, .78] }
const isDark = () => (root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark', paper = () => { Field.dark = isDark() ? 1 : 0 }
new MutationObserver(paper).observe(root, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paper); paper()
const think = (v) => { Orb.set(v); root.toggleAttribute('data-think', v > .4) }

/* ── The record. Work moves between agents: one builds, another tries to break it, a third reads it cold ── */
let num = 412, focus = ROOMS[0], agentFocus = null, held = null
const pick = (l) => l[Math.floor(Math.random() * l.length)], log = [], dirty = new Set()
const card = (title, o = {}) => ({ id: num++, title, c: 'todo', a: null, by: null, tester: null, reader: null, p: 0, round: 1, hops: [], since: Date.now(), risky: Math.random() < .25, ...o })
const AUTO0 = { web: 1, pay: 0, mob: 1, api: 2, inf: 2, doc: 2 }
ROOMS.forEach((r, i) => {
  r.auto = AUTO0[r.id]; r.feed = []; r.list = r.cards.map((t, k) => { const a = r.agents[k % r.agents.length]; return card(t, { c: 'work', a, by: a, p: .1 + Math.random() * .7 }) })
  r.todo.forEach((t) => r.list.push(card(t)))
  const [A, B, C] = r.agents, k = r.list[0]
  const past = (k) => { k.by = A; k.tester = B; k.reader = C; k.round = 2; k.hops = [[A, B, SAY.build[i % 3]], [B, A, SAY.fail[i % 4]], [A, B, SAY.fix[i % 2]], [B, C, SAY.pass[i % 2]]] }
  if (i < 2) { past(k); k.c = 'you'; k.a = null; k.p = 1; k.hops.push([C, null, SAY.you[i]]) } else if (i === 3) { k.c = 'check'; k.phase = 'test'; k.by = A; k.tester = B; k.a = B; k.p = .2; k.hops = [[A, B, SAY.build[1]]]; r.list[1].a = A; r.list[1].by = A }
  r.feed = k.hops.slice(-4).map(([f, t, s]) => ({ f, t, s })); if (!r.feed.length) r.feed = [{ f: A, t: B, s: 'I take the hard one. You start on the tests.' }, { f: B, t: A, s: 'Agreed. Tell me when there is something to break.' }]
  r.ask = i === 4 ? { who: r.agents[1], q: 'May I restart the staging database?', why: 'My rollback test needs a clean start. I checked, and nobody else is using it.' } : null
})
const find = (id) => { for (const r of ROOMS) { const k = r.list.find((x) => x.id === id); if (k) return [r, k] } return [] }
const waiting = (r) => r.list.filter((k) => k.c === 'you').length, paused = (r) => waiting(r) >= 2
const busy = (r, a) => r.ask?.who === a || r.list.some((k) => k.a === a && (k.c === 'work' || k.c === 'check'))
const lineOf = (k) => k.c === 'work' ? (k.round > 1 ? FIXING : BUILDING)[Math.min(5, Math.floor(k.p * 6))] : k.phase === 'test' ? (k.p < .3 ? 'Trying it the way a person would' : k.p < .65 ? 'Trying to break it' : `Check ${Math.round(k.p * 38)} of 38`) : k.p < .5 ? 'Reading it without the backstory' : 'Asking what could go wrong'
const showOf = (r, k) => k.c === 'work' ? 'code' : k.phase === 'read' ? 'diff' : ['web', 'mob', 'doc'].includes(r.id) ? 'web' : 'test'
/* Finished steps come first, then fixes, then new work: that is what keeps handovers moving. */
function assign(r) {
  for (const k of r.list) {
    if (k.a || (k.c !== 'check' && k.c !== 'work') || (paused(r) && !k.mine)) continue
    const idle = r.agents.filter((a) => !busy(r, a))
    const a = k.c === 'work' ? (idle.includes(k.by) ? k.by : r.agents.includes(k.by) ? null : idle[0]) : idle.find((x) => x !== k.by && (k.phase === 'test' || x !== k.tester))
    if (!a) continue
    const f = k.phase === 'read' && k.c === 'check' ? k.tester : k.c === 'work' ? k.tester : k.by; k.a = a; k.p = k.c === 'work' ? .3 : .02
    if (k.c === 'work') k.by = a; else k[k.phase === 'test' ? 'tester' : 'reader'] = a
    talkTo(r, f, a, k.say, k, k.c === 'work' ? 'fail' : k.phase === 'read' ? 'done' : 'work'); dirty.add(r)
  }
  for (const a of r.agents) {
    if (r.ask?.who === a) { a.state = 'need'; a.line = r.ask.q; a.card = null; continue }
    let k = r.list.find((x) => x.a === a && (x.c === 'work' || x.c === 'check'))
    if (!k && !paused(r)) { k = r.list.find((x) => x.c === 'todo'); if (k) { k.c = 'work'; k.a = k.by = a; k.p = .02; dirty.add(r) } }
    if (k) { a.state = k.c; a.card = k; a.line = a.told ?? lineOf(k); a.screen = showOf(r, k) } else { a.state = 'idle'; a.card = null; a.help = 0; a.line = paused(r) ? 'Holding until you catch up' : 'Free for the next thing' }
  }
}
const decisions = () => ROOMS.flatMap((r) => [...(r.ask ? [{ r, ask: r.ask }] : []), ...r.list.filter((k) => k.c === 'you').map((k) => ({ r, k }))])
const pitch = (k) => `I built it${k.round > 1 ? `, ${k.tester?.n ?? 'a second agent'} broke it once and I fixed the cause` : ` and ${k.tester?.n ?? 'a second agent'} could not break it`}. ${k.reader?.n ?? 'A third agent'} read it cold.`

/* One agent speaks to another. The words land in the room, and the work flies across. */
function talkTo(r, f, t, s, k, tone) {
  s ??= pick(SAY.build); r.feed.push({ f, t, s }); if (r.feed.length > 14) r.feed.shift(); if (k) k.hops.push([f, t, s])
  dirty.add(r); if (tone) hop(r, f, t, tone, k?.title)
}
function finish(r, k) {
  if (k.c === 'work') { k.say = pick(k.round > 1 ? SAY.fix : SAY.build); k.c = 'check'; k.phase = 'test'; k.a = null; k.p = 0; k.bad = k.round === 1 && Math.random() < .45 }
  else if (k.phase === 'test') {
    if (k.bad) { k.say = pick(SAY.fail); k.c = 'work'; k.round++; k.a = null; k.bad = false; if (k.mine || Math.random() < .4) lead(`${k.tester.n} broke “${k.title}”. ${k.by.n} is fixing the cause.`) } else { k.say = pick(SAY.pass); k.phase = 'read'; k.a = null; k.p = 0 }
  } else {
    const you = r.auto === 0 || (r.auto === 1 && k.risky) || k.mine; k.c = you ? 'you' : 'done'; k.a = null; k.rule = !you; k.since = Date.now(); k.p = 1
    talkTo(r, k.reader, null, pick(you ? SAY.you : SAY.rule), k, you ? 'need' : null); if (you) lead(`${k.by.n} finished “${k.title}”. It needs your yes.`)
  }
  dirty.add(r)
}

/* ── The lead acts on its own, says why, and can always be undone ── */
let nowUndo = null
function lead(t, undo) { log.unshift({ t, undo, at: Date.now() }); if (log.length > 30) log.pop(); nowUndo = undo ? log[0] : null; const n = $('#now'); $('#nowt').textContent = t; $('#undo').hidden = !undo; if (!still) n.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' }) }
function move(a, from, to) {
  const s = spot(from, a)?.getBoundingClientRect() ?? $('#orb').getBoundingClientRect()
  if (from) from.agents.splice(from.agents.indexOf(a), 1); if (to) { to.agents.push(a); to.feed.push({ f: a, t: null, s: from ? `Coming over from ${from.n}. I have read the plan.` : 'I have read the goal and the code around it. Ready.' }) }
  a.card = null; a.help = 0; for (const r of [from, to]) if (r) redraw(r)
  const e = to ? spot(to, a) : $('#orb'); if (e && !still) carry(s, e, face(a), 1250)
}
function lend(from, to, a, why) { move(a, from, to); lead(why, () => { if (to.agents.includes(a) && !busy(to, a)) move(a, to, from); else if (to.agents.includes(a)) { to.list.filter((k) => k.a === a).forEach((k) => { k.a = null; if (k.c === 'work') k.c = 'todo'; k.p = 0 }); move(a, to, from) } }) }
let nextLend = 8
function staff() {
  if (--nextLend > 0) return
  const free = (r) => r.agents.find((a) => !busy(r, a) && a !== agentFocus && !r.list.some((k) => k.by === a && k.c === 'work' && !k.a))
  for (const r of ROOMS) for (const a of r.agents) if (a.hired && !busy(r, a) && r.agents.length > 3 && !r.list.some((k) => k.mine && k.c !== 'done' && k.c !== 'you') && a !== agentFocus) { nextLend = 10; move(a, r, null); SPARE.push(a.n); return lead(`${a.n} is finished in ${r.n}, so I let them go.`) }
  const load = (r) => r.list.filter((k) => k.c === 'todo' || ((k.c === 'work' || k.c === 'check') && !k.a)).length
  const to = ROOMS.filter((r) => !paused(r) && r.agents.length < 5 && (r.agents.length < 3 || load(r) > 0)).sort((a, b) => a.agents.length - b.agents.length || load(b) - load(a))[0]
  const from = ROOMS.filter((r) => r !== to && (paused(r) ? r.agents.length > 1 : r.agents.length > 3) && free(r)).sort((a, b) => paused(b) - paused(a))[0]
  if (!to || !from) return
  const a = free(from); nextLend = 16; lend(from, to, a, paused(from) ? `${from.n} is waiting for you, so I sent ${a.n} to help ${to.n}.` : `${to.n} had more work than hands, so I moved ${a.n} over from ${from.n}.`)
}

/* ── In the air: work, and agents themselves, crossing the screen ── */
const spot = (r, a) => r && a ? $(cam.s > .55 ? `.shot[data-s="${a.n}"] .cap .dial` : `.crew .dial[data-a="${a.n}"]`, r.el) : null
function carry(s, e, html, ms, cls = '') {
  const b = e.getBoundingClientRect(), d = document.createElement('div'); if (!b.width || b.right < -50 || b.left > W + 50 || b.bottom < -50 || b.top > innerHeight + 50) return
  d.className = `fly ${cls}`; d.innerHTML = html; $('#air').append(d); const w = Math.max(b.width, s.width, 34); if (!cls) d.style.width = w + 'px'
  const side = Math.abs(b.left - s.left) < 60 ? 70 : 0, x0 = s.left + s.width / 2, y0 = s.top + s.height / 2, x1 = b.left + b.width / 2, y1 = b.top + b.height / 2, up = clamp(Math.hypot(x1 - x0, y1 - y0) * .28, 24, 130)
  e.style.opacity = cls ? '' : 0; const P = []; for (let i = 0; i <= 14; i++) { const t = i / 14; P.push({ transform: `translate(${mix(x0, x1, t) - side * 4 * t * (1 - t)}px,${mix(y0, y1, t) - up * 4 * t * (1 - t)}px) translate(-50%,-50%) scale(${cls ? 1 : mix(s.width / w, b.width / w, t) * (1 + .35 * Math.sin(Math.PI * t))})`, opacity: cls && i === 0 ? 0 : cls && i === 14 ? .2 : 1 }) }
  const done = () => { d.remove(); e.style.opacity = '' }; d.animate(P, { duration: ms, easing: 'cubic-bezier(.5,.05,.25,1)', fill: 'both' }).finished.then(done, done)
  return [x0, y0, (x0 + x1) / 2 - side * 2, (y0 + y1) / 2 - up * 2, x1, y1]
}
function hop(r, f, t, tone, title) {
  if (still || fly || document.hidden || !r.on || (cam.s > .55 && r !== focus) || level === 'screen') return
  const near = cam.s > .55, s = spot(r, f), e = t ? spot(r, t) : near ? $('.brought', r.el) : $('#needs'); if (!s || !e) return
  const col = tone === 'fail' ? 'var(--fail)' : TONE[tone], q = carry(s.getBoundingClientRect(), e.getBoundingClientRect().height > 1 ? e : $('#needs'), near && title ? `<b>${esc(title)}</b>` : '', near ? 1150 : 900, near ? 'parcel' : 'spark'); if (!q) return
  $('#air').lastChild.style.setProperty('--t', col)
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', `M${q[0]} ${q[1]}Q${q[2]} ${q[3]} ${q[4]} ${q[5]}`); p.setAttribute('pathLength', 1); p.style.stroke = col; $('#trail').append(p)
  p.animate([{ strokeDashoffset: 1, opacity: .9 }, { strokeDashoffset: 0, opacity: .9, offset: .5 }, { strokeDashoffset: 0, opacity: 0 }], { duration: 2300, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' }).finished.then(() => p.remove(), () => p.remove())
}

/* ── Agents. The shape and letter say who, the ring says state and progress ── */
const SHAPE = [[6, .085], [4, .15], [9, .055], [5, .10]].map(([n, m]) => { const p = []; for (let i = 0; i < 90; i++) { const g = i / 90 * 6.28319, q = 35 * (1 + m * Math.cos(g * n)); p.push(`${(50 + q * Math.sin(g)).toFixed(1)} ${(50 - q * Math.cos(g)).toFixed(1)}`) } return `M${p.join('L')}Z` })
function face(a, tiny) {
  return `<svg class="dial ${a.state}" data-a="${a.n}" data-h="${a.help || 0}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="var(--tone2)" stroke-width="5"/><circle class="arc" cx="50" cy="50" r="46" fill="none" stroke="${TONE[a.state]}" stroke-width="6" pathLength="100" stroke-dasharray="${arc(a)} 100" stroke-linecap="round" transform="rotate(-90 50 50)"/><g class="hand"><path d="${SHAPE[a.face]}" fill="url(#g${a.hue})"/></g><text x="50" y="62" fill="${a.hue === 2 ? '#3a2400' : '#fff'}">${a.n[0]}</text>${tiny ? '' : `<g class="sats"><g>${[0, 180].map((g) => `<circle cx="50" cy="-8" r="9" fill="url(#g${a.hue})" stroke="var(--solid)" stroke-width="3" transform="rotate(${g} 50 50)"/>`).map((c) => `<g>${c}</g>`).join('')}</g></g>`}</svg>`
}
const arc = (a) => a.state === 'need' ? 100 : a.state === 'idle' ? 0 : a.card ? Math.round(clamp(a.card.p, .03, 1) * 100) : 60
document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${HUES.map((h, i) => `<radialGradient id="g${i}" cx=".36" cy=".28" r=".85"><stop offset="0" stop-color="color-mix(in srgb,${h} 62%,#fff)"/><stop offset=".55" stop-color="${h}"/><stop offset="1" stop-color="color-mix(in srgb,${h} 82%,#20104a)"/></radialGradient>`).join('')}</svg>`)

/* ── Screens. Drawn once at 1200 x 750, scaled to wherever they are shown ── */
const hl = (s) => esc(s).replace(/(&#39;.*?&#39;|`.*?`)/g, '<span class="st">$1</span>').replace(/\b(import|from|export|async|function|const|await|if|return)\b/g, '<span class="kw">$1</span>').replace(/(\/\/.*)$/, '<span class="cm">$1</span>')
const head = (t, a) => `<header><s></s><s></s><s></s>&nbsp; ${t}<em>${a.tool}</em></header>`
function screen(a, t) {
  const k = Math.floor(t)
  if (a.screen === 'code') { const CODE_ = a.hue % 2 ? CODE2 : CODE, total = CODE_.join('\n').length, at = (k * 9) % (total + 260); let left = at; const out = []; CODE_.forEach((l, i) => { if (left < 0) return; const s = l.slice(0, left); left -= l.length + 1; out.push(`<i>${i + 1}</i>${hl(s)}${left < 0 ? '<span class="caret"></span>' : ''}`) }); return `<div class="win">${head(a.hue % 2 ? 'src/refund.ts' : 'src/export.ts', a)}<pre>${out.join('\n')}</pre></div>` }
  if (a.screen === 'test') { const bad = a.card?.bad && a.card.p > .6, n = bad ? 6 : Math.min(TESTS.length, k % 14); return `<div class="win">${head('npm test', a)}<pre>$ npm test -- export\n\n${TESTS.slice(0, n).map((x) => `<span class="ok">✓</span> ${x}`).join('\n')}\n\n${bad ? '<span class="minus">✗ survives a dropped connection</span>\nFound one. Sending it back.' : n === TESTS.length ? '<span class="ok">8 passed</span> in 2.1 s' : `running ${n + 1} of ${TESTS.length}<span class="caret"></span>`}</pre></div>` }
  if (a.screen === 'diff') { const n = 1 + (k % 11); return `<div class="win">${head('charge.ts, 1 of 3 files', a)}<pre>${DIFF.slice(0, n).map(([m, s]) => m === '-' ? `<span class="minus">- ${esc(s)}</span>` : m === '+' ? `<span class="plus">+ ${esc(s)}</span>` : `  ${hl(s)}\n`).join('')}</pre></div>` }
  const st = k % 9, pos = st < 3 ? [620, 420] : st < 6 ? [1050, 120] : [560, 560]
  return `<div class="win">${head('localhost:5173/recipes', a)}<div class="web"><span class="btn" style="scale:${st === 5 ? .95 : 1}">Export</span><h4>Your recipes</h4>${[['Lemon and herb chicken', '#d9a441', '45 min'], ['Black bean soup', '#5a3a35', '30 min'], ['Tomato galette', '#c4452f', '1 h 10'], ['Miso greens', '#53793f', '15 min'], ['Plum cake', '#6d3b5e', '55 min']].map(([n, c, m]) => `<div class="r"><u style="background:radial-gradient(circle at 40% 35%,color-mix(in srgb,${c} 70%,#fff),${c} 60%)"></u><b>${n}</b><span>${m}</span></div>`).join('')}<div class="toast" style="opacity:${st > 5 ? 1 : 0};transform:translateY(${st > 5 ? 0 : 16}px)">recipes.csv saved, 48 recipes</div></div><div class="cur" style="transform:translate(${pos[0]}px,${pos[1]}px)"><svg width="30" height="34" viewBox="0 0 15 17"><path d="M1 1l12 8-5.6 1L5 15.6z" fill="#6ADCE0" stroke="#0c0c0e" stroke-width="1.2"/></svg><b>${a.n}</b></div></div>`
}

/* ── Rooms ─────────────────────────────────────────────────────────────── */
let W = 0, H = 0, top0 = 0, cols = 3, gap = 0, floorS = .3
ROOMS.forEach((r) => {
  const el = r.el = document.createElement('section'); el.className = 'room'; el.setAttribute('aria-label', r.n)
  el.innerHTML = `<button class="sum" aria-label="Open ${r.n}"><h2>${r.n}</h2><p class="goal">${r.goal}</p><span class="crew"></span><p class="say"></p></button><div class="full"><div class="side"><div><h2>${r.n}</h2><p class="goal">${r.goal}</p></div><div class="seg auto" role="group" aria-label="How much ${r.n} decides without you">${AUTO.map((x, i) => `<button data-auto="${i}">${x}</button>`).join('')}</div><div class="planbox"><h3>The lead’s plan</h3><div class="plan"></div></div><div class="mem"><h3>Learned from you</h3><ul>${r.rules.map((x) => `<li>${x}</li>`).join('')}</ul></div></div><div class="team"></div><div class="talk"><div class="brought"></div><h3>Between the agents</h3><div class="feed" aria-label="What the agents say to each other"></div></div></div>`
  world.append(el)
})
const agentOf = (n) => { for (const r of ROOMS) { const a = r.agents.find((x) => x.n === n); if (a) return [r, a] } return [] }
/* Only touch the page when the markup changed: a button that is replaced while a finger is on it loses the tap. */
function put(el, h) { if (el && el._h !== h) { el._h = h; el.innerHTML = h } }
const nameOf = (a) => a ? a.n : 'You'
function drawSum(r) {
  const y = r.list.find((k) => k.c === 'you'), need = !!(r.ask || y), m = r.feed[r.feed.length - 1]; r.el.classList.toggle('need', need)
  put($('.crew', r.el), r.agents.map((a) => a.n).join() === r._crew ? $('.crew', r.el)._h : r.agents.map((a) => face(a)).join('')); r._crew = r.agents.map((a) => a.n).join()
  const s = $('.sum .say', r.el); s.classList.toggle('need', need); put(s, r.ask ? `<b>${r.ask.who.n}</b> asks: ${esc(r.ask.q)}` : y ? `<b>${y.by.n}</b> brought you: ${esc(y.title)}` : `<b>${m.f.n}</b>${m.t ? ` to <b>${m.t.n}</b>` : ''}: ${esc(m.s)}`)
}
function sync(r) {
  for (const a of r.agents) $$(`.dial[data-a="${a.n}"]`, r.el).forEach((d) => { d.setAttribute('class', `dial ${a.state}`); d.dataset.h = a.help || 0; const c = $('.arc', d); c.setAttribute('stroke-dasharray', `${arc(a)} 100`); c.setAttribute('stroke', TONE[a.state]) })
  if (cam.s < .5) return
  $$('.shot', r.el).forEach((s) => { const a = r.agents.find((x) => x.n === s.dataset.s); if (!a) return; const l = $('.cap u', s); if (l.textContent !== a.line) l.textContent = a.line; $('.cap em', s).textContent = roleOf(a); $('.scr', s).style.setProperty('--lit', TONE[a.state]) })
}
const roleOf = (a) => a.state === 'need' ? 'asking you' : !a.card ? '' : a.card.c === 'work' ? a.card.round > 1 ? 'fixing' : 'building' : a.card.phase === 'test' ? 'breaking it' : 'reading it cold'
/* Every agent has its own computer, and it is always on show. */
function drawTeam(r) {
  const box = $('.team', r.el), have = new Map([...box.children].map((e) => [e.dataset.s, e]))
  r.agents.forEach((a) => { let e = have.get(a.n); have.delete(a.n); if (!e) { e = document.createElement('button'); e.className = 'shot'; e.dataset.s = a.n; e.setAttribute('aria-label', `Watch ${a.n}`); e.innerHTML = `<span class="scr"><div></div></span><span class="cap">${face(a)}<span><b>${a.n}</b> <em></em><u></u></span></span>`; a.html = ''; box.append(e) } })
  have.forEach((e) => e.remove()); fitTeam(r)
}
function fitTeam(r) {
  const box = $('.team', r.el), n = r.agents.length, w = box.clientWidth, h = box.clientHeight, g = W < 900 ? 10 : 18, cap = W < 900 ? 46 : 56; if (!w || !n) return
  let best = [0, 1]; for (let c = 1; c <= 3; c++) { const rows = Math.ceil(n / c), cw = Math.min((w - (c - 1) * g) / c, ((h - (rows - 1) * g) / rows - cap) * 1.6); if (cw > best[0]) best = [cw, c] }
  box.style.gridTemplateColumns = `repeat(${best[1]},${Math.floor(best[0])}px)`; $$('.scr>div', box).forEach((d) => { d.style.transform = `scale(${Math.floor(best[0]) / 1200})` })
}
function stepLine(k) { return k.c === 'you' ? 'Needs your yes' : k.c === 'done' ? k.rule ? 'Merged under your rule' : 'You accepted it' : k.c === 'todo' ? k.found ? `${k.found.n} found this` : k.mine ? 'New, from you' : 'Next' : !k.a ? paused(ROOMS.find((r) => r.list.includes(k))) && !k.mine ? 'Holding until you catch up' : k.c === 'work' ? `Going back to ${k.by.n}` : k.phase === 'read' ? 'Needs someone who has not seen it' : 'Waiting for someone to break it' : `${k.a.n} ${k.c === 'work' ? k.round > 1 ? 'is fixing it' : 'is building it' : k.phase === 'test' ? 'is trying to break it' : 'is reading it cold'}` }
function drawPlan(r) {
  const box = $('.plan', r.el), rank = { you: 0, check: 1, work: 1, todo: 2, done: 3 }, have = new Map([...box.children].map((e) => [e.dataset.id, e])), was = new Map([...box.children].map((e) => [e, e.offsetTop]))
  const l = [...r.list].sort((a, b) => rank[a.c] - rank[b.c] || (b.mine | 0) - (a.mine | 0) || (a.c === 'done' ? b.since - a.since : a.id - b.id)).slice(0, 12)
  l.forEach((k, i) => { let e = have.get(String(k.id)); have.delete(String(k.id)); if (!e) { e = document.createElement('button'); e.className = 'step'; e.dataset.id = k.id; e.innerHTML = `<i></i><span><b></b><u></u></span>`; $('b', e).textContent = k.title; e._new = true }
    e.className = `step ${k.c}${k.round > 1 && k.c === 'work' ? ' back' : ''}`; $('u', e).textContent = stepLine(k); if (box.children[i] !== e) box.insertBefore(e, box.children[i] ?? null) })
  have.forEach((e) => e.remove()); if (still || r !== focus || cam.s < .5) return
  for (const e of box.children) { const t = was.get(e); if (t === undefined) e.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' }); else if (Math.abs(t - e.offsetTop) > 2) e.animate([{ transform: `translateY(${t - e.offsetTop}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.2,1)' }) }
}
function drawTalk(r) {
  const y = r.ask ? null : r.list.find((k) => k.c === 'you')
  put($('.brought', r.el), r.ask ? `<div class="bring">${face(r.ask.who)}<div><b>${esc(r.ask.q)}</b><p>${esc(r.ask.why)}</p><div class="do"><button class="btn1" data-act="allow" data-r="${r.id}">Allow once</button><button class="btn2" data-act="deny" data-r="${r.id}">No</button></div></div></div>` : y ? `<div class="bring">${face(y.by)}<div><b>${esc(y.title)}</b><p>${pitch(y)}</p><div class="do"><button class="btn1" data-act="accept" data-k="${y.id}">Accept</button><button class="btn2" data-act="proof" data-k="${y.id}">See the proof</button></div></div></div>` : '')
  const box = $('.feed', r.el); for (const m of r.feed) { if (m.el) continue; const e = m.el = document.createElement('div'); e.className = m.f ? 'line' : 'line me'; e.innerHTML = `${m.f ? face(m.f, 1) : '<i></i>'}<p><b>${nameOf(m.f)}</b>${m.t ? ` to <b>${m.t.n}</b>` : ''}<br>${esc(m.s)}</p>`; box.append(e); if (!still && r === focus && r._ready) e.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' }) }
  while (box.children.length > 14) box.firstChild.remove(); r._ready = true
  $$('.auto button', r.el).forEach((b, i) => { b.classList.toggle('on', i === r.auto); b.setAttribute('aria-pressed', i === r.auto) })
}
function redraw(r) { assign(r); drawTeam(r); drawSum(r); drawPlan(r); drawTalk(r); sync(r); dirty.delete(r); chrome() }

/* ── The camera. One number says where you are: how close ──────────────── */
const cam = { x: 0, y: 0, s: 1 }; let fly = null
function layout() {
  W = innerWidth; const phone = W < 900, bar = 122; top0 = 64; H = innerHeight - top0 - bar; cols = phone ? 2 : 3
  const hi = phone ? 92 : 116, rows = Math.ceil(ROOMS.length / cols), pad = phone ? 12 : 44, g = phone ? 12 : 26
  floorS = (W - pad * 2 - g * (cols - 1)) / cols / W; gap = g / floorS
  const RH = (innerHeight - top0 - bar - hi - (phone ? 4 : 18) - g * (rows - 1)) / rows / floorS; ROOMS.H = RH
  ROOMS.forEach((r, i) => { r.x = (i % cols) * (W + gap); r.y = Math.floor(i / cols) * (RH + gap); r.w = W; r.h = RH; const e = r.el.style; e.left = r.x + 'px'; e.top = r.y + 'px'; e.width = W + 'px'; e.height = RH + 'px'
    const full = $('.full', r.el); full.style.height = H + 'px'; full.style.bottom = 'auto'
    const s = $('.sum', r.el).style; s.width = W * floorS + 'px'; s.height = RH * floorS + 'px'; s.transform = `scale(${1 / floorS})` })
  ROOMS.forEach(fitTeam)
  $('#hello').style.top = top0 + (phone ? 12 : 16) + 'px'
  const by = Object.fromEntries(ROOMS.map((r) => [r.id, r])); const w = $('#wires'); w.innerHTML = WIRES.map(([a, b]) => { const A = by[a], B = by[b], ax = A.x + W / 2, ay = A.y + RH / 2, bx = B.x + W / 2, by_ = B.y + RH / 2, hz = Math.abs(ax - bx) > Math.abs(ay - by_), d = hz ? `M${ax} ${ay}C${(ax + bx) / 2} ${ay} ${(ax + bx) / 2} ${by_} ${bx} ${by_}` : `M${ax} ${ay}C${ax} ${(ay + by_) / 2} ${bx} ${(ay + by_) / 2} ${bx} ${by_}`; return `<path d="${d}"/><path class="f" d="${d}"/>` }).join('')
  $$('path', w).forEach((p) => { const L = p.getTotalLength(), u = 60 / floorS * .5; p.style.strokeWidth = 1.6 / floorS; p.style.setProperty('--a', u + 'px'); p.style.setProperty('--b', L + 'px'); p.style.setProperty('--c', L + u + 'px') })
}
const goalOf = (lv) => {
  if (lv === 'floor') { const tw = (cols * W + (cols - 1) * gap) * floorS, hi = W < 900 ? 92 : 116; return { s: floorS, x: (W - tw) / 2, y: top0 + hi } }
  if (lv === 'room') { const m = W < 900 ? 1 : .985; return { s: m, x: (W - W * m) / 2 - focus.x * m, y: top0 - focus.y * m + (W < 900 ? 0 : 2) } }
  const q = screenRect(agentFocus), s = Math.min((W - (W < 900 ? 16 : 70)) / q.w, (H - 14) / q.h); return { s, x: W / 2 - (q.x + q.w / 2) * s, y: top0 + (H - 12) / 2 - (q.y + q.h / 2) * s }
}
function screenRect(a) { const [r] = agentOf(a.n), s = $(`.shot[data-s="${a.n}"] .scr`, r.el), b = s.getBoundingClientRect(); return { x: (b.left - cam.x) / cam.s, y: (b.top - cam.y) / cam.s, w: b.width / cam.s, h: b.height / cam.s } }
let level = 'floor', scrS = 3.5
function go(lv, o = {}) {
  if (o.room) focus = o.room; if (o.agent) { agentFocus = o.agent; focus = agentOf(o.agent.n)[0] } if (lv === 'screen' && (!agentFocus || agentOf(agentFocus.n)[0] !== focus)) agentFocus = focus.agents[0]
  if (lv === 'screen') { const sh = $(`.shot[data-s="${agentFocus.n}"]`, focus.el), box = sh.parentElement; box.scrollLeft = sh.offsetLeft - (box.clientWidth - sh.offsetWidth) / 2 }
  level = lv; const b = goalOf(lv), a = { ...cam }; if (lv === 'screen') scrS = Math.max(1.2, b.s); $('#lead').hidden = true; $('#tray').hidden = true; $('#needs').setAttribute('aria-expanded', false); chrome(); paintScreens(true)
  if (still || o.now) { Object.assign(cam, b); apply(); return }
  const d = Math.abs(Math.log(b.s / a.s)), ms = clamp(420 + d * 330, 420, 1050), t0 = performance.now(); fly = (now) => { const t = clamp((now - t0) / ms, 0, 1), e = 1 - Math.pow(1 - t, 3.4), k = t < .5 ? mix(4 * t * t * t, e, t * 2) : e, s = a.s * Math.pow(b.s / a.s, k); const f = Math.abs(b.s - a.s) < 1e-3 ? k : (s - a.s) / (b.s - a.s); cam.s = s; cam.x = mix(a.x, b.x, f); cam.y = mix(a.y, b.y, f); if (t >= 1) { Object.assign(cam, b); fly = null } apply() }
}
function apply() {
  world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.s})`
  const f = sstep(floorS * 1.35, .78, cam.s), hl = 1 / Math.min(cam.s, 1.3)
  world.style.setProperty('--hl', hl + 'px'); world.style.setProperty('--rr', 28 / Math.min(cam.s, 1.2) + 'px')
  for (const r of ROOMS) { const x = r.x * cam.s + cam.x, y = r.y * cam.s + cam.y, on = x < W && y < innerHeight && x + r.w * cam.s > 0 && y + r.h * cam.s > 0; r.on = on; const a = $('.sum', r.el).style, b = $('.full', r.el).style; const me = r === focus; r.el.style.visibility = on && (me || f < .98) ? '' : 'hidden'; r.el.style.opacity = me ? 1 : 1 - sstep(.3, .95, f); r.el.style.zIndex = me ? 2 : 1; r.el.style.setProperty('--rb', me ? 1 - sstep(.3, .9, f) : 1); r.el.style.height = me ? mix(ROOMS.H, H, f) + 'px' : ROOMS.H + 'px'; a.opacity = 1 - sstep(0, .5, f); a.visibility = f > .5 ? 'hidden' : ''; b.opacity = sstep(.35, 1, f); b.visibility = f < .35 ? 'hidden' : '' }
  $('#wires').style.opacity = 1 - f; world.style.setProperty('--cap', 1 - sstep(1.2, 1.5, cam.s)); const h = $('#hello').style; h.opacity = 1 - sstep(0, .22, f); h.transform = `translateY(${-f * 40}px)`; $('#note').style.opacity = 1 - sstep(0, .3, f)
  const sc = scrS, z = cam.s <= 1 ? Math.log(cam.s / floorS) / Math.log(1 / floorS) : 1 + clamp(Math.log(cam.s) / Math.log(sc), 0, 1), bs = $$('#zoom button'), i = clamp(Math.floor(z), 0, 1), q = clamp(z - i, 0, 1), t = $('#thumb').style; t.left = mix(bs[i].offsetLeft, bs[i + 1].offsetLeft, q) + 'px'; t.width = mix(bs[i].offsetWidth, bs[i + 1].offsetWidth, q) + 'px'
}
/* After a free zoom or pan, come to rest at the nearest level. */
let rest = 0
const LV = ['floor', 'room', 'screen']
let g0 = 0
function settle() {
  if (!g0) g0 = cam.s
  clearTimeout(rest); rest = setTimeout(() => {
    if (pinch) return
    const cx = (W / 2 - cam.x) / cam.s, cy = (top0 + H / 2 - cam.y) / cam.s, dir = cam.s / g0, base = goalOf(level).s, at = LV.indexOf(level); g0 = 0
    /* Which way the hand was going wins: a clear push in goes one level in, a clear pull out goes one out. */
    let to = cam.s < Math.sqrt(floorS) * .92 ? 0 : cam.s < 1.7 ? 1 : 2
    if (dir > 1.1) to = Math.max(to, Math.min(2, cam.s > base * 1.05 ? at + 1 : at)); else if (dir < .91) to = Math.min(to, Math.max(0, cam.s < base * .95 ? at - 1 : at))
    if (to === 0) return go('floor')
    const near = ROOMS.reduce((m, q) => { const d = Math.hypot(q.x + W / 2 - cx, q.y + (q === focus && cam.s > .7 ? H : ROOMS.H) / 2 - cy); return d < m[0] ? [d, q] : m }, [1e9])[1]
    const r = (level === 'floor' && dir > 1.1) || (cam.s > .7 && Math.abs(cx - focus.x - W / 2) < W * .3) ? focus : near
    if (to === 1) return go('room', { room: r })
    let best = null, bd = 1e9; for (const a of r.agents) { const s = screenRect(a), d = Math.hypot(s.x + s.w / 2 - cx, s.y + s.h / 2 - cy); if (d < bd) { bd = d; best = a } }
    go('screen', { agent: best })
  }, 170)
}
function zoomAt(x, y, k) { fly = null; if (!g0) g0 = cam.s; if (cam.s < .55) { const wx = (x - cam.x) / cam.s, wy = (y - cam.y) / cam.s, h = ROOMS.reduce((m, q) => { const d = Math.hypot(q.x + W / 2 - wx, q.y + ROOMS.H / 2 - wy); return d < m[0] ? [d, q] : m }, [1e9])[1]; focus = h } const s = clamp(cam.s * k, floorS * .8, 7), f = s / cam.s; cam.x = x - (x - cam.x) * f; cam.y = y - (y - cam.y) * f; cam.s = s; apply(); settle() }
stage.addEventListener('wheel', (e) => { e.preventDefault(); const m = e.deltaMode === 1 ? 16 : 1; if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.4 && !e.ctrlKey) { fly = null; cam.x -= e.deltaX * m; apply(); settle(); return } zoomAt(e.clientX, e.clientY, Math.exp(-clamp(e.deltaY * m, -120, 120) * (e.ctrlKey ? .012 : .0032))) }, { passive: false })
let pinch = null, dragged = false
const two = (e) => { const [a, b] = e.touches; return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) } }
stage.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { pinch = two(e); dragged = true } }, { passive: true })
stage.addEventListener('touchmove', (e) => { if (pinch && e.touches.length === 2) { e.preventDefault(); const n = two(e); fly = null; cam.x += n.x - pinch.x; cam.y += n.y - pinch.y; zoomAt(n.x, n.y, n.d / pinch.d); pinch = n } }, { passive: false })
stage.addEventListener('touchend', (e) => { if (pinch && e.touches.length < 2) { pinch = null; settle(); setTimeout(() => { dragged = false }, 60) } })
let drag = null
stage.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, y: e.clientY, m: false } })
addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.m && Math.hypot(dx, dy) < 6) return; drag.m = dragged = true; fly = null; cam.x += dx; cam.y += dy; drag.x = e.clientX; drag.y = e.clientY; apply() })
addEventListener('pointerup', () => { if (drag?.m) { settle(); setTimeout(() => { dragged = false }, 30) } drag = null })

/* ── Chrome ────────────────────────────────────────────────────────────── */
function chrome() {
  const d = decisions(), n = d.length, b = $('#needs'); b.className = n ? '' : 'none'; put(b, n ? `${n} need${n === 1 ? 's' : ''} you` : 'All clear')
  const w = ROOMS.flatMap((r) => r.agents).filter((a) => a.state === 'work' || a.state === 'check').length, hr = new Date().getHours()
  $('#hi').innerHTML = `Good ${hr < 5 ? 'evening' : hr < 12 ? 'morning' : hr < 18 ? 'afternoon' : 'evening'}. <span>${n ? `${n} thing${n === 1 ? '' : 's'} need${n === 1 ? 's' : ''} you.` : 'Nothing needs you.'}</span>`
  $('#hisub').textContent = `${w} agents are working${W < 900 ? ' and checking each other' : ', checking each other and staffing themselves'}`; const g = $('#goal'), ph = level === 'floor' ? 'Say what you want done' : level === 'room' ? `Tell ${focus.n} what you want` : `Tell ${agentFocus?.n} something`; if (g.placeholder !== ph) { g.placeholder = ph; g.setAttribute('aria-label', ph); $('#go').textContent = level === 'floor' ? 'Start' : 'Send' }
  $('#crumb').innerHTML = level === 'floor' ? 'Fernhill' : `<i>‹ </i>${focus.n}`
  $$('#zoom button').forEach((q) => { q.classList.toggle('on', q.dataset.lv === level); q.setAttribute('aria-current', q.dataset.lv === level) })
  root.dataset.lv = level
  const hud = $('#hud'); hud.className = level === 'screen' ? '' : 'off'
  if (level === 'screen' && agentFocus) { const mine = held === agentFocus; if (hud._a !== agentFocus || hud._m !== mine) { hud._a = agentFocus; hud._m = mine; hud.innerHTML = `${face(agentFocus)}<span><b>${mine ? 'You have the controls' : agentFocus.n}</b><i style="font-style:normal"> ${mine ? `${agentFocus.n} is waiting` : esc(agentFocus.line)}</i></span><button class="btn2" data-act="next">Next</button><button class="btn1" data-act="take">${mine ? 'Hand back' : 'Take over'}</button>` } }
  if (!$('#tray').hidden) drawTray()
}
function drawTray() {
  const T = $('#tray'), d = decisions(); if (!T.firstChild) T.append(document.createElement('h2')); T.firstChild.textContent = d.length ? 'Needs you' : 'Nothing needs you'
  const have = new Map([...T.querySelectorAll('.dec')].map((e) => [e.dataset.key, e]))
  for (const { r, k, ask } of d) {
    const key = ask ? `a-${r.id}-${ask.q}` : `k-${k.id}`; if (have.delete(key)) continue
    const e = document.createElement('div'); e.className = 'dec'; e.dataset.key = key
    e.innerHTML = ask ? `<b>${esc(ask.q)}</b><p>${ask.who.n} in ${r.n}. ${esc(ask.why)}</p><div><button class="btn1" data-act="allow" data-r="${r.id}">Allow once</button><button class="btn2" data-act="deny" data-r="${r.id}">Deny</button></div>` : `<b>${esc(k.title)}</b><p>${k.by.n} in ${r.n}: ${pitch(k)}</p><div><button class="btn1" data-act="accept" data-k="${k.id}">Accept</button><button class="btn2" data-act="proof" data-k="${k.id}">See the proof</button></div>`
    T.append(e)
  }
  for (const e of have.values()) e.remove()
}
function accept(id) { const [r, k] = find(id); if (!k || k.c !== 'you') return; const e = level === 'floor' ? r.el : $('.brought', r.el), b = e.getBoundingClientRect(); k.c = 'done'; k.rule = false; k.since = Date.now(); r.feed.push({ f: k.by, t: null, s: `Merged. ${paused(r) ? 'One more is waiting for you.' : 'On to the next one.'}` }); redraw(r); if (!still) Field.ripple(b.left + b.width / 2, b.top + b.height / 2) }

/* ── Proof ─────────────────────────────────────────────────────────────── */
let from = null, back = null
function proof(id) {
  const [r, k] = find(id); if (!k) return; const e = $(`.step[data-id="${id}"]`, r.el), eb = e?.getBoundingClientRect(); from = level !== 'floor' && r === focus && eb?.width ? eb : null; back = document.activeElement
  const ready = k.c === 'you', done = k.c === 'done', who = k.by ?? r.agents[0]
  $('#proof').innerHTML = `<div class="in"><h2 id="ptitle">${esc(k.title)}</h2><p class="ver" style="color:${done || ready ? 'var(--donet)' : 'var(--ink2)'}">${done ? 'Accepted into main' : ready ? 'Proven on this exact change. Yours to accept.' : k.c === 'todo' ? 'Not started' : 'Still being changed'}</p>
  <div class="replay"><pre id="rp"></pre><label for="scrub"><span id="rs"></span><input id="scrub" type="range" min="0" max="100" value="${ready || done ? 100 : Math.round(k.p * 70)}"></label></div>
  <dl><dt>Asked for</dt><dd>${esc(k.title)}. ${esc(r.rules[0])}.</dd>${k.hops.length ? `<dt>How it got here</dt><dd><ul class="hops">${k.hops.map(([f, t, s]) => `<li>${face(f, 1)}<span><b>${f.n}</b>${t ? ` to <b>${t.n}</b>` : ''}: ${esc(s)}</span></li>`).join('')}</ul></dd>` : ''}<dt>Changed</dt><dd>3 files, <span class="ok">+41</span> <span style="color:var(--failt)">−6</span>, by ${who.n} with ${who.tool}</dd><dt>Checked</dt><dd><ul>${ready || done ? `<li><span class="ok">✓</span> 38 tests, run by the app after the last edit</li><li><span class="ok">✓</span> Tried in the running app, with a recording</li><li><span class="ok">✓</span> Read by ${k.reader?.n ?? 'a third agent'}, who never saw how it was built</li>` : '<li>Not yet</li>'}</ul></dd><dt>Cost</dt><dd>$1.12 and 14 minutes</dd><dt>Not proven</dt><dd>${ready || done ? 'How it behaves on a very slow connection' : 'Everything above, until the checks run'}</dd></dl></div>
  <div class="act"><span style="color:var(--ink3)">#${k.id}</span><button class="btn2" data-act="close">${ready ? 'Later' : 'Close'}</button>${ready ? `<button class="btn2" data-act="send" data-k="${k.id}">Send back</button><button class="btn1" data-act="accept" data-k="${k.id}">Accept</button>` : ''}</div>`
  $('#proof').hidden = $('#veil').hidden = false; const s = $('#scrub'); s.oninput = scrub; scrub(); $('#proof .act button:last-child').focus({ preventScroll: true })
  if (from && !still) { const b = $('#proof').getBoundingClientRect(); $('#proof').animate([{ transform: `translate(${from.left - b.left}px,${from.top - b.top}px) scale(${from.width / b.width},${from.height / b.height})`, opacity: .4 }, { transform: 'none', opacity: 1 }], { duration: 440, easing: 'cubic-bezier(.2,.85,.2,1)' }) }
}
function scrub() {
  const v = +$('#scrub').value, all = CODE.join('\n').length, words = v < 12 ? 'Reading the code' : v < 45 ? 'Writing the change' : v < 58 ? 'A second agent broke it, and it came back' : v < 78 ? 'Fixing the cause' : v < 100 ? `Running check ${Math.ceil((v - 78) / 22 * 38)} of 38` : 'Finished. Drag to see how it was made (sample code).'
  $('#rs').textContent = words; let left = clamp((v - 8) / 70, 0, 1) * all; const o = []; CODE.forEach((l, i) => { if (left <= 0) return; o.push(`<i>${i + 1}</i>${hl(l.slice(0, Math.ceil(left)))}`); left -= l.length + 1 }); const p = $('#rp'); p.innerHTML = o.join('\n') || '<i> </i>'; p.scrollTop = 1e4
}
function closeProof() { const p = $('#proof'); if (p.hidden) return; $('#veil').hidden = true; if (from && !still) { const b = p.getBoundingClientRect(); p.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${from.left - b.left}px,${from.top - b.top}px) scale(${from.width / b.width},${from.height / b.height})`, opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.4,0,.6,1)' }).onfinish = () => { p.hidden = true } } else p.hidden = true; back?.focus?.({ preventScroll: true }) }

/* ── The Lead ──────────────────────────────────────────────────────────── */
let talk = [], detail = 1
const answers = {
  did: () => ({ t: [log.length ? log[0].t : 'Nothing yet.', log.length ? `${log.length} things, newest first. Anything with Undo can still be taken back.` : 'Nothing yet.', log.length ? `${log.length} things, newest first. I move agents, reorder plans and send weak work back without asking. I never accept risky work, spend past a limit or touch production without you.` : 'Nothing yet.'], fig: log.length ? `<div class="fig acts">${log.slice(0, 7).map((x, i) => `<div><span>${esc(x.t)}</span>${x.undo ? `<button class="btn2" data-undo="${i}">Undo</button>` : ''}</div>`).join('')}</div>` : '' }),
  needs: () => { const d = decisions(), n = d.length; return { t: [n ? `${n} to decide.` : 'Nothing.', n ? `${n} to decide. ${d.map((x) => x.ask ? `${x.ask.who.n} asks a question` : x.k.title).join('; ')}.` : 'Nothing needs you. Everything is moving.', n ? `${n} to decide. ${d.map((x) => x.ask ? `${x.ask.who.n} in ${x.r.n} wants to know: ${x.ask.q}` : `${x.k.title}, in ${x.r.n}, passed all 38 checks and is waiting for your yes`).join('. ')}. Nothing else is blocked by these.` : 'Nothing needs you. Every room is working, and finished work that fits one of your rules is being accepted as it arrives.'] } },
  day: () => { const l = ROOMS.map((r) => [r.n, r.list.filter((k) => k.c === 'done').length]), n = l.reduce((a, b) => a + b[1], 0); return { t: [`${n} accepted.`, `${n} pieces of work accepted. Nothing was rolled back.`, `${n} pieces of work accepted, each with its checks run on the exact change. Nothing was rolled back. The bars show where they landed.`], fig: `<div class="fig"><div class="n"><div><b>${n}</b><span>accepted</span></div><div><b>$${(n * 1.12).toFixed(2)}</b><span>spent on them</span></div></div>${l.map(([a, b]) => `<div class="hb"><span>${a}</span><i style="width:${Math.max(2, b / Math.max(1, ...l.map((x) => x[1])) * 100)}%"></i><b>${b}</b></div>`).join('')}</div>` } }
}
function drawLead() { const L = $('#lead'); L.innerHTML = `<div class="row"><h2>Lead</h2><div class="seg" aria-label="How much detail">${['One line', 'Short', 'Full'].map((x, i) => `<button data-d="${i}" class="${i === detail ? 'on' : ''}">${x}</button>`).join('')}</div></div>${talk.map((m) => m.me ? `<p class="msg me">${esc(m.me)}</p>` : `${detail ? m.fig ?? '' : ''}<p class="msg">${esc(m.t[detail])}</p>`).join('')}<div class="sug"><button data-q="did">What did you do on your own?</button><button data-q="needs">What needs me?</button><button data-q="day">What got done today?</button><button data-q="goal">Add dark mode to the web app</button></div>`; L.scrollTop = 1e5 }
function openLead(o) { $('#lead').hidden = !o; $('#tray').hidden = true; if (o) { if (!talk.length) talk = [answers.did()]; drawLead() } }
/* A goal: the lead reads it, writes the plan, hires who it needs and starts. Nobody presses anything else. */
function start(text) {
  const t = text.trim().slice(0, 80); if (!t) return
  if (level === 'screen' && agentFocus) { const a = agentFocus, [r] = agentOf(a.n); r.feed.push({ f: null, t: a, s: t }); a.told = 'Got it. Changing course now'; a.line = a.told; setTimeout(() => { a.told = null; r.feed.push({ f: a, t: null, s: `Done as you said: ${t}` }); dirty.add(r) }, 5000); redraw(r); chromeLight(); return }
  const l = t.toLowerCase(), hit = (w) => w.some((x) => l.includes(x))
  const r = level === 'room' ? focus : hit(['pay', 'refund', 'charge', 'invoice', 'price']) ? ROOMS[1] : hit(['mobile', 'phone', 'iphone', 'android', 'app store']) ? ROOMS[2] : hit(['search', 'api', 'fast', 'endpoint']) ? ROOMS[3] : hit(['deploy', 'server', 'backup', 'database', 'build']) ? ROOMS[4] : hit(['doc', 'guide', 'release', 'changelog']) ? ROOMS[5] : ROOMS[0]
  const name = t[0].toUpperCase() + t.slice(1), at = (ms, f) => setTimeout(f, still ? 0 : ms); r.list = r.list.filter((k) => k.c !== 'todo')
  if (level !== 'room') go('room', { room: r }); think(1); at(5200, () => think(0)); lead('Reading what you asked for and the code it touches'); nextLend = 20
  const steps = [name, 'Decide what should happen when it fails', 'Show it to someone who has never used it']
  at(1500, () => lead('Writing the plan, hardest part first'))
  steps.forEach((s, i) => at(1700 + i * 420, () => { r.list.unshift(card(s, { mine: true, c: 'plan' })); r.list[0].c = 'todo'; r.list[0].hold = true; drawPlan(r) }))
  at(3300, () => { const n = Math.min(2, 6 - r.agents.length, SPARE.length), got = []; for (let i = 0; i < n; i++) { const a = { n: SPARE.shift(), tool: ['Claude Code', 'Codex'][i % 2], hue: (num + i * 3) % 8, face: (num + i) % 4, screen: 'code', state: 'idle', line: 'Reading the plan', hired: true, help: 0 }; got.push(a); at(i * 350, () => move(a, null, r)) }
    lead(got.length ? `This needs fresh hands, so I brought in ${got.map((a) => a.n).join(' and ')}.` : `${r.n} has enough hands. They take it next.`); at(1900, () => { redraw(r); lead(`${r.n} has started. You will get one thing to accept.`) }) })
  talk.push({ me: t }, { t: [`Started in ${r.n}.`, `Started in ${r.n}. One agent builds it, another tries to break it, a third reads it cold.`, `Started in ${r.n}. One agent builds it, another tries to break it, and a third reads it without the backstory. They send it back to each other until it holds. Then you get one thing to accept.`] })
}

/* Voice, acted out: the page cannot use a microphone, so it hears a sample sentence. */
let hearing = 0
function listen() {
  const g = $('#goal'), m = $('#mic'); clearInterval(hearing); if (m.classList.contains('on')) { m.classList.remove('on'); g.value = ''; think(0); return }
  const say = (level === 'screen' ? 'Try it on a slow connection first' : level === 'room' ? 'Make this work for people who only use a keyboard' : 'Let people refund a single item').split(' '); let i = 0; m.classList.add('on'); g.value = ''; think(1)
  hearing = setInterval(() => { if (i < say.length) g.value = say.slice(0, ++i).join(' '); else if (i++ > say.length + 2) { clearInterval(hearing); m.classList.remove('on'); g.value = ''; think(0); start(say.join(' ')) } }, 230)
}

/* ── Hands ─────────────────────────────────────────────────────────────── */
document.addEventListener('click', (e) => {
  if (dragged) return
  const t = e.target.closest('button'); if (!t) { if (!e.target.closest('#lead,#tray,#proof,#ask')) { $('#lead').hidden = $('#tray').hidden = true; if (e.target.id === 'veil') closeProof(); else if (level === 'screen' && !e.target.closest('.shot,#hud,#bar,#top')) go('room') } return }
  const act = t.dataset.act
  if (t.closest('#zoom')) return go(t.dataset.lv)
  if (t.id === 'home') return go('floor'); if (t.id === 'orbbtn') return openLead($('#lead').hidden)
  if (t.id === 'theme') { root.dataset.theme = isDark() ? 'light' : 'dark'; return }
  if (t.id === 'mic') return listen()
  if (t.id === 'needs') { const o = $('#tray').hidden; $('#lead').hidden = true; $('#tray').hidden = !o; t.setAttribute('aria-expanded', o); if (o) drawTray(); return }
  if (t.classList.contains('sum')) return go('room', { room: ROOMS.find((r) => r.el === t.parentElement) })
  if (t.dataset.s) return level === 'screen' && t.classList.contains('shot') ? 0 : go('screen', { agent: agentOf(t.dataset.s)[1] })
  if (t.classList.contains('step')) return proof(+t.dataset.id)
  if (t.dataset.auto) { const r = ROOMS.find((x) => x.el.contains(t)); r.auto = +t.dataset.auto; lead([`${r.n} will bring you every finished change.`, `${r.n} will only bring you risky changes.`, `${r.n} will merge what passes and tell you after.`][r.auto]); return redraw(r) }
  if (t.id === 'nowt') return openLead($('#lead').hidden)
  if (t.dataset.undo || t.id === 'undo') { const x = t.dataset.undo ? log[+t.dataset.undo] : nowUndo; if (x?.undo) { const u = x.undo; x.undo = null; u(); nextLend = 40; lead('Undone. Everyone is back where they were.'); if (!$('#lead').hidden) { talk[talk.length - 1] = answers.did(); drawLead() } } return }
  if (t.dataset.d) { detail = +t.dataset.d; return drawLead() }
  if (t.dataset.q) { if (t.dataset.q === 'goal') return start(t.textContent); const a = answers[t.dataset.q](); talk.push({ me: t.textContent }, a); return drawLead() }
  if (act === 'accept') { closeProof(); accept(+t.dataset.k) } else if (act === 'proof') { const id = +t.dataset.k, [r] = find(id); go('room', { room: r }); setTimeout(() => proof(id), still ? 0 : 900) } else if (act === 'close') closeProof()
  else if (act === 'send') { const [r, k] = find(+t.dataset.k); k.c = 'work'; k.round++; k.a = null; k.say = 'You sent this back. Looking again.'; k.tester ??= r.agents[0]; closeProof(); redraw(r); lead(`${k.by.n} is looking at “${k.title}” again.`) }
  else if (act === 'allow' || act === 'deny') { const r = ROOMS.find((x) => x.id === t.dataset.r); const who = r.ask.who; r.feed.push({ f: null, t: who, s: act === 'allow' ? 'Yes, once.' : 'No.' }, { f: who, t: null, s: act === 'allow' ? 'Thank you. Restarting it now.' : 'Understood. I will test on a copy instead.' }); r.ask = null; redraw(r) }
  else if (act === 'take') { held = held === agentFocus ? null : agentFocus; chrome() } else if (act === 'next') { const l = focus.agents; go('screen', { agent: l[(l.indexOf(agentFocus) + 1) % l.length] }) }
})
$('#ask').addEventListener('submit', (e) => { e.preventDefault(); const g = $('#goal'); start(g.value); g.value = ''; g.blur() })
$('#goal').addEventListener('input', () => think($('#goal').value ? .5 : 0))
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('#proof').hidden) return closeProof(); if (!$('#lead').hidden || !$('#tray').hidden) { $('#lead').hidden = $('#tray').hidden = true; return } if (level !== 'floor') go(level === 'screen' ? 'room' : 'floor') } if (e.target.matches('input') || !$('#proof').hidden) return; const i = '123'.indexOf(e.key); if (i > -1) go(['floor', 'room', 'screen'][i]); if (e.key.startsWith('Arrow') && level === 'room') { const n = ROOMS.indexOf(focus), d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key], r = ROOMS[n + d]; if (r) go('room', { room: r }) } })
$('#fuel').innerHTML = FUEL.map(([n, p]) => `<div><svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="#333339" stroke-width="2.6"/><circle cx="8" cy="8" r="6" fill="none" stroke="#c9c9d0" stroke-width="2.6" pathLength="100" stroke-dasharray="${p} 100" transform="rotate(-90 8 8)"/></svg>${n} <b>${p}% left</b></div>`).join('')

/* ── Time ──────────────────────────────────────────────────────────────── */
let clock = 0
function paintScreens(force) { for (const r of ROOMS) if (force ? r === focus : r.on && cam.s > .5) r.agents.forEach((a, i) => { if (held === a && a.html) return; const el = $(`.shot[data-s="${a.n}"] .scr>div`, r.el); if (!el) return; const h = screen(a, clock + a.hue * 5 + i * 3); if (h !== a.html) { if (a.screen === 'web' && $('.web', el)) { const n = document.createElement('div'); n.innerHTML = h; const c = $('.cur', el), to = $('.cur', n).style.transform; $('.toast', el).style.cssText = $('.toast', n).style.cssText; $('.btn', el).style.cssText = $('.btn', n).style.cssText; c.style.transform = to } else el.innerHTML = h; a.html = h } }) }
function tick() {
  if (document.hidden) return
  for (const r of ROOMS) {
    for (const k of [...r.list]) {
      if (!k.a || held === k.a || r.ask?.who === k.a) continue
      k.p += k.c === 'work' ? .018 + Math.random() * .034 : .07 + Math.random() * .08; if (k.p >= 1) finish(r, k)
    }
    if (!r.list.some((k) => k.c === 'todo') && !paused(r) && Math.random() < .12) { const a = pick(r.agents), used = r.list.map((k) => k.title), t = [...FOUND[r.id], ...r.todo, ...r.cards].find((x) => !used.includes(x)); if (t) { r.list.push(card(t, { found: a })); talkTo(r, a, null, pick(SAY.found)) } }
    if (Math.random() < .035) { const a = pick(r.agents); if (a.state === 'work' && !a.help) { a.help = 1 + (Math.random() < .5); talkTo(r, a, null, SAY.help[a.help - 1]) } } for (const a of r.agents) if (a.help && (a.state !== 'work' || Math.random() < .03)) a.help = 0
    if (r.list.length > 20) { const d = r.list.filter((k) => k.c === 'done').sort((a, b) => a.since - b.since)[0]; r.list = r.list.filter((k) => k !== d) }
    assign(r); if (dirty.has(r)) redraw(r); else if (r.on) sync(r)
  }
  staff(); chromeLight()
}
function chromeLight() { if (level === 'screen' && agentFocus && held !== agentFocus) { const i = $('#hud i'), h = agentFocus.help ? ` with ${agentFocus.help === 1 ? 'a helper' : '2 helpers'}` : ''; if (i) i.textContent = ` ${agentFocus.line}${h}` } }
function lamps() {
  let i = 0; const L = Field.lights, K = Field.cols; L.fill(0)
  for (const r of ROOMS) for (let j = 0; j < r.agents.length && i < Field.N; j++) { const a = r.agents[j], c = RGB[a.state] ?? RGB.idle, near = cam.s > .6, fx = (j + .5) / r.agents.length, x = (r.x + r.w * fx) * cam.s + cam.x, y = (r.y + r.h * (near ? (j % 2 ? .25 : .75) : j % 2 ? .1 : .95)) * cam.s + cam.y
    const you = !near && r.el.classList.contains('need'), pulse = a.state === 'need' || you ? .75 + .25 * Math.sin(performance.now() / 420) : 1; if (x < -400 || x > W + 400 || y < -400 || y > innerHeight + 400) { i++; continue }
    L.set([x, y, near ? 300 : 150, (near ? .8 : .62) * (a.state === 'idle' ? .3 : 1) * pulse], i * 4); K.set(you && j === 0 ? RGB.need : c, i * 3); i++ }
}
let last = 0
function frame(now) { requestAnimationFrame(frame); if (document.hidden) return; if (fly) fly(now); else if (now - last < 30) return; last = now; lamps(); Field.cam[0] = cam.x; Field.cam[1] = cam.y; Field.cam[2] = cam.s; Field.draw(); Orb.draw(still ? 1 : now / 1000) }
addEventListener('resize', () => { Field.size(); layout(); go(level, { now: true }) })
ROOMS.forEach(assign); Field.size(); ROOMS.forEach(drawTeam); layout(); Object.assign(cam, goalOf('floor')); ROOMS.forEach((r) => { drawTeam(r); drawSum(r); drawPlan(r); drawTalk(r); sync(r) }); lead('Six rooms are staffed. I will move people as the work changes.'); dirty.clear(); chrome(); apply(); paintScreens(); requestAnimationFrame(frame)
document.fonts?.ready.then(() => apply())
if (!still) setInterval(tick, 800); setInterval(() => { if (still || document.hidden) return; clock += 1; if (!fly) paintScreens() }, 260)
window.__go = go; window.__rooms = ROOMS
}
