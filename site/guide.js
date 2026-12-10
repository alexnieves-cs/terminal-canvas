/* M822 (GD5). The guide's one script: search over the index build-site
   writes (docs/search-index.json) and a copy button on every block of code.
   Loaded from the site's own origin under `script-src 'self'`; a page without
   it still reads, links and shows its code. Written with textContent only, so
   nothing from the index is ever parsed as HTML. */
;(() => {
  'use strict'

  // ── Copy buttons ──────────────────────────────────────────────────────────
  for (const pre of document.querySelectorAll('.docs__page pre')) {
    const code = pre.querySelector('code') ?? pre
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'copy'
    button.textContent = 'Copy'
    button.setAttribute('aria-label', 'Copy this code')
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code.textContent ?? '')
        button.textContent = 'Copied'
      } catch {
        button.textContent = 'Select and copy'
      }
      setTimeout(() => { button.textContent = 'Copy' }, 1600)
    })
    pre.classList.add('has-copy')
    pre.append(button)
  }

  // ── The side list on a phone ──────────────────────────────────────────────
  // Folded, so a page starts with its own words; the summary says where the reader is.
  const menu = document.querySelector('details.docs__menu')
  if (menu !== null && window.matchMedia('(max-width: 760px)').matches) menu.open = false

  // ── Search ────────────────────────────────────────────────────────────────
  const form = document.querySelector('form.search')
  if (form === null) return
  const input = form.querySelector('input')
  const list = form.querySelector('.search__results')
  form.hidden = false

  let index = null
  let loading = null
  const load = () => {
    loading ??= fetch('./search-index.json').then((r) => r.json()).then((data) => {
      index = data.map((e) => ({ ...e, hay: `${e.p} ${e.h} ${e.x}`.toLowerCase(), title: e.p.toLowerCase(), head: e.h.toLowerCase() }))
    }).catch(() => { index = [] })
    return loading
  }

  /** Every word must appear; a word in the page title outranks one in a heading, which outranks the body. */
  const search = (query) => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length === 0 || index === null) return []
    const hits = []
    for (const e of index) {
      if (!words.every((w) => e.hay.includes(w))) continue
      let score = 0
      for (const w of words) {
        if (e.title.includes(w)) score += 10
        if (e.head.includes(w)) score += 6
        score += Math.min(e.x.toLowerCase().split(w).length - 1, 5)
      }
      // A page's opening section, when it matches, beats one of its own sections only on a tie.
      if (e.h === '') score += 0.5
      hits.push({ e, score })
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, 8).map((h) => h.e)
  }

  /** A short piece of the text around the first word, with that word marked. */
  const snippet = (text, words) => {
    const lower = text.toLowerCase()
    const at = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0
    const start = Math.max(0, at - 50)
    const piece = (start > 0 ? '…' : '') + text.slice(start, start + 140) + (start + 140 < text.length ? '…' : '')
    const frag = document.createDocumentFragment()
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
    for (const part of piece.split(re)) {
      if (part === '') continue
      if (words.includes(part.toLowerCase())) {
        const mark = document.createElement('mark')
        mark.textContent = part
        frag.append(mark)
      } else frag.append(part)
    }
    return frag
  }

  const render = () => {
    const query = input.value.trim()
    list.replaceChildren()
    if (query === '') return
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const hits = search(query)
    if (hits.length === 0) {
      const li = document.createElement('li')
      li.className = 'search__none'
      li.textContent = index === null ? 'Loading…' : `Nothing in the guide matches "${query}".`
      list.append(li)
      return
    }
    for (const e of hits) {
      const li = document.createElement('li')
      const a = document.createElement('a')
      a.href = e.u
      const where = document.createElement('strong')
      where.textContent = e.h === '' ? e.p : `${e.p} › ${e.h}`
      const text = document.createElement('span')
      text.append(snippet(e.x, words))
      a.append(where, text)
      li.append(a)
      list.append(li)
    }
  }

  input.addEventListener('focus', load)
  input.addEventListener('input', () => { load().then(render); render() })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { input.value = ''; render(); input.blur() }
    if (event.key === 'ArrowDown') { const first = list.querySelector('a'); if (first) { event.preventDefault(); first.focus() } }
  })
  list.addEventListener('keydown', (event) => {
    const links = [...list.querySelectorAll('a')]
    const at = links.indexOf(document.activeElement)
    if (event.key === 'ArrowDown' && at < links.length - 1) { event.preventDefault(); links[at + 1].focus() }
    if (event.key === 'ArrowUp') { event.preventDefault(); (at > 0 ? links[at - 1] : input).focus() }
    if (event.key === 'Escape') { input.focus() }
  })
  // The list closes when focus leaves the search, as a menu does; the query stays for a second look.
  form.addEventListener('focusout', (event) => { if (!form.contains(event.relatedTarget)) list.replaceChildren() })
  input.addEventListener('focus', () => { if (input.value.trim() !== '') render() })
  // Enter goes to the best hit instead of submitting the form to nowhere.
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const first = list.querySelector('a')
    if (first) window.location.href = first.href
  })
  // `/` searches from anywhere on the page, unless the reader is typing.
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
    const t = event.target
    if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
    event.preventDefault()
    input.focus()
  })
})()
