import type { ElementFacts } from '../shared/browser-agent'

/**
 * M1200. WHAT IS READ OFF AN ELEMENT, in a script world of its own.
 *
 * These run through `Runtime.callFunctionOn` in an isolated world: they see the page's elements and none of its
 * scripts, so a page cannot redefine `getAttribute` to say a password field is a search box. A form can still hide its
 * own properties behind fields named after them (`<input name="elements">`), which is why a form is only ever asked
 * through the prototype.
 *
 * Nothing here says `instanceof`. An element of a frame may carry another frame's classes, and an input that is "not an
 * HTMLInputElement" would be judged as nothing to worry about.
 */
const HTML = `const H = (e, n) => e.namespaceURI === 'http://www.w3.org/1999/xhtml' && n.split(' ').includes(e.localName)
  const hostOf = (e) => { const r = e.getRootNode(); return r.nodeType === 11 && r.host ? r.host : null }`

export const WORLD = 'terminal-canvas'

/** `this` is the node a ref names, or the one the pointer is over. Answers `ElementFacts`. */
export const FACTS_FN = `function () {
  ${HTML}
  const attr = (e, n) => { const v = Element.prototype.getAttribute.call(e, n); return v === null ? '' : String(v).slice(0, 400) }
  const is = (e, s) => Element.prototype.matches.call(e, s)
  const up = (e) => e.parentElement || hostOf(e)
  const WHAT = 'a[href],button,input,select,textarea,label,summary,[role=button],[role=link],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=option],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=treeitem],[tabindex]:not([tabindex^="-"]),[contenteditable]'
  let el = this.nodeType === 1 ? this : this.parentElement || hostOf(this)
  if (!el) return null
  // One the keyboard is only sent to by a script is a button too, when it is small. A big one is a part of the page.
  const small = (e) => is(e, '[tabindex]') && String(e.innerText || e.textContent || '').trim().length <= 120
  for (let e = el, i = 0; e && i < 40; e = up(e), i++) if (is(e, WHAT) || small(e)) { el = e; break }
  if (H(el, 'label') && el.control) el = el.control
  // A web component's button holds a slot, and its words belong to the component around it.
  const slotted = (e) => [...e.querySelectorAll('slot')].slice(0, 5).flatMap((s) => s.assignedNodes({ flatten: true })).map((n) => n.textContent || '').join(' ')
  const text = (e) => (String(e.innerText || e.textContent || '') + ' ' + slotted(e)).trim().slice(0, 300)
  const label = (e) => {
    const by = attr(e, 'aria-labelledby').split(/\\s+/).filter(Boolean).map((id) => e.getRootNode().getElementById?.(id)).filter(Boolean).map(text)
    const tied = e.labels ? [...e.labels].map(text) : []
    const pictures = [...e.querySelectorAll('img[alt],svg[aria-label],title')].slice(0, 5).map((p) => attr(p, 'alt') || attr(p, 'aria-label') || text(p))
    const said = is(e, 'input') ? (/^(submit|button|reset|image)$/.test(e.type) ? [e.value, attr(e, 'alt')] : []) : is(e, 'textarea,select') ? [] : [text(e)]
    return [attr(e, 'aria-label'), ...by, ...tied, ...said, ...pictures, attr(e, 'title')].filter(Boolean).join(' ').trim().slice(0, 600)
  }
  // The words in front of it and after it, which is where a page says what a button is for.
  const beside = (e) => {
    const said = (next) => {
      let words = ''
      for (let from = e, i = 0; from && i < 5 && words.length < 25; from = hostOf(from), i++) {
        const walk = document.createTreeWalker(from.getRootNode(), 4)
        walk.currentNode = from
        for (let n = walk[next](), k = 0; n && k < 400 && words.length < 25; n = walk[next](), k++) {
          const p = n.parentElement
          if (from.contains(n) || !p || is(p, 'script,style,noscript,template') || String(n.data).trim() === '') continue
          // A word the cut fell in goes, and says so: it could be half a key.
          const t = String(n.data)
          const part = (t.length <= 200 ? t : next === 'nextNode' ? t.slice(0, 200).replace(/[\\x21-\\x7e]+$/, '') + '\u2026' : '\u2026' + t.slice(-200).replace(/^[\\x21-\\x7e]+/, '')).replace(/\\s+/g, ' ').trim()
          words = (next === 'nextNode' ? words + ' ' + part : part + ' ' + words).trim()
        }
      }
      return words
    }
    return [said('previousNode'), said('nextNode')]
  }
  const form = el.form || null
  let sendBeside = ['', '']
  let formCard = false
  let formSend = ''
  if (form) {
    const all = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'elements').get.call(form)
    // Hidden ones hold no card a person gave. A form too long to look through is treated as one that pays.
    const list = Array.prototype.slice.call(all, 0, 5000).filter((f) => f.type !== 'hidden')
    formCard = all.length > 5000 || list.some((f) => /\\bcc-|card.?(number|no\\b)|\\bcv[vc]\\b|cardnumber/i.test([attr(f, 'autocomplete'), attr(f, 'name'), attr(f, 'id'), attr(f, 'placeholder'), attr(f, 'aria-label'), f.labels ? [...f.labels].map(text).join(' ') : ''].join(' ')))
    const send = list.find((f) => H(f, 'button input') && (f.type === 'submit' || f.type === 'image'))
    formSend = send ? label(send) : ''
    if (send) sendBeside = beside(send)
  }
  const around = beside(el)
  const style = getComputedStyle(el)
  const typed = H(el, 'input') && !/^(submit|button|reset|image|checkbox|radio|file|hidden)$/.test(el.type)
  return {
    tag: el.localName, type: is(el, 'input,button') ? String(el.type) : '', autocomplete: attr(el, 'autocomplete'),
    names: attr(el, 'name') + ' ' + attr(el, 'id'), label: label(el), placeholder: attr(el, 'placeholder'),
    masked: (style.webkitTextSecurity || 'none') !== 'none',
    // A button somebody made writable is still a button.
    editable: typed || H(el, 'textarea select') || (el.isContentEditable === true && !H(el, 'button summary') && !is(el, '[role=button]')),
    disabled: is(el, ':disabled') || attr(el, 'aria-disabled') === 'true', href: H(el, 'a') ? String(el.href).slice(0, 400) : '',
    formCard, formSend, near: around[0], after: around[1], sendNear: sendBeside[0], sendAfter: sendBeside[1]
  }
}`

/** Is `at` (what the pointer would press) this element, a part of it, or its label? */
export const HOLDS_FN = `function (at) {
  ${HTML}
  // By what is drawn: words put into a component's slot lie in the button around that slot.
  const up = (e) => e.assignedSlot || e.parentNode || (e.nodeType === 11 ? e.host : null)
  const mine = this.nodeType === 1 ? this : this.parentElement
  for (let e = at, i = 0; e && i < 200; e = up(e), i++) if (e === this || e === mine || (e.nodeType === 1 && H(e, 'label') && e.control === this)) return true
  // Words in a slot are answered for by the component they were given to, one level above the button that shows them.
  return this.nodeType === 1 && this.getRootNode().host === at && this.querySelector('slot') !== null
}`

/** What covers an element, in a few words. */
export const NAME_FN = `function () { const e = this.nodeType === 1 ? this : this.parentElement; return e ? (e.localName + ' ' + String(e.innerText || Element.prototype.getAttribute.call(e, 'aria-label') || '').replace(/\\s+/g, ' ').slice(0, 400)).trim() : '' }`

/** The site of the document an element is in, which in a frame is not the page's. */
export const ORIGIN_FN = `function () { return String(self.origin) }`

/** What has the keyboard in this document, through the shadow roots that can be seen into. */
export const ACTIVE = `(() => { let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement; return e })()`

/** Fields a person sets with a picker, and lists: set the value the way the picker would, and say so to the page. */
export const SET_FN = `function (value) {
  ${HTML}
  if (this.nodeType !== 1) return null
  const tell = () => { this.dispatchEvent(new Event('input', { bubbles: true, composed: true })); this.dispatchEvent(new Event('change', { bubbles: true })) }
  if (H(this, 'select')) {
    const want = value.trim().toLowerCase()
    const all = [...this.options]
    const hit = all.find((o) => o.label.trim().toLowerCase() === want) || all.find((o) => o.value.toLowerCase() === want) || all.find((o) => want && o.label.toLowerCase().includes(want))
    if (!hit) return { choices: all.slice(0, 40).map((o) => o.label.trim().slice(0, 80)) }
    if (hit.disabled) return { choices: [] }
    this.selectedIndex = hit.index
    tell()
    return { set: hit.label.trim().slice(0, 200) }
  }
  if (H(this, 'input') && /^(date|time|month|week|datetime-local|color|range)$/.test(this.type)) {
    const before = this.value
    this.value = value
    if (this.value === '' && value !== '') { this.value = before; return { choices: [] } }
    tell()
    return { set: this.value }
  }
  return null
}`

/** Select what a field holds, so typing replaces it. */
export const SELECT_FN = `function (end) {
  ${HTML}
  if (this.nodeType === 1 && H(this, 'input textarea')) {
    if (!end) { this.select(); return this.value.length }
    try { this.setSelectionRange(this.value.length, this.value.length) } catch { /* a number field has no caret to move */ }
    return 0
  }
  const s = this.ownerDocument.getSelection()
  s.selectAllChildren(this)
  if (end) s.collapseToEnd()
  return String(this.textContent || '').length
}`

/**
 * Put into every page before its own scripts. A page may not print (the system's own window would open over the app)
 * and may not write the person's clipboard, which every program on this computer shares. A page can undo this for
 * itself; it is a courtesy, and the walls are elsewhere.
 */
export const QUIET_PAGE = `(() => {
  const fix = (o, n, v) => { try { Object.defineProperty(o, n, { value: v, configurable: false, writable: false }) } catch {} }
  fix(window, 'print', () => {})
  const run = Document.prototype.execCommand
  fix(Document.prototype, 'execCommand', function (c, ...r) { return /^(copy|cut|paste)$/i.test(String(c)) ? false : run.call(this, c, ...r) })
  for (const n of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) if (n in window) fix(window, n, () => Promise.reject(new DOMException('Not here', 'NotAllowedError')))
})()`

export function factsOf(value: unknown): ElementFacts | null {
  if (typeof value !== 'object' || value === null || typeof (value as ElementFacts).tag !== 'string') return null
  return value as ElementFacts
}
