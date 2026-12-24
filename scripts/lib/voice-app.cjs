'use strict'
/* M1260. The built app with the One zoom window on, driven from outside for the
   menu bar panel's checks (scripts/verify-one-voice-panel.cjs). Main is reached through its inspector: a menu
   bar item cannot be clicked from a test, so its own click event is sent. The
   planner is a script that answers with a fixed plan. No agent runs. */
const { chmodSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { dirname, join } = require('node:path')
const R = require('./real-app.cjs')

const PLAN = { why: 'The file has to exist before the button can offer it, so the button waits', tasks: [
  { id: 'csv', title: 'Write a member’s recipes to a CSV file', detail: 'One row for each recipe.', done: 'A comma comes back the same', after: [], checks: [] },
  { id: 'button', title: 'Put an Export button on the recipes page', detail: 'Call the export and save the file.', done: 'Pressing it saves a file', after: ['csv'], checks: [] }
] }

async function openVoiceApp(o = {}) {
  const home = R.scratchUserData('one-voice'), userData = join(home, 'data'), bin = join(home, 'bin'), repo = join(home, 'code', 'recipes')
  const put = (at, text) => { mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text) }
  mkdirSync(userData, { recursive: true })
  // A shell script: this file runs under Electron, which is no node to write after a #!.
  put(join(home, 'plan.json'), JSON.stringify({ type: 'result', subtype: 'success', is_error: false, structured_output: PLAN, total_cost_usd: 0.1 }) + '\n')
  put(join(bin, 'claude'), `#!/bin/sh\ncase "$*" in\n*--version*) echo '2.1.0 (Claude Code)' ;;\n*--json-schema*) sleep ${(o.thinkMs ?? 300) / 1000}; cat ${JSON.stringify(join(home, 'plan.json'))} ;;\n*) exit 1 ;;\nesac\n`)
  chmodSync(join(bin, 'claude'), 0o755)
  // The app asks the login shell for its PATH, whichever shell that is.
  for (const rc of ['.bashrc', '.bash_profile', '.profile', '.zshrc', '.zprofile']) put(join(home, rc), `export PATH=${JSON.stringify(bin)}:"$PATH"\n`)
  put(join(repo, 'package.json'), JSON.stringify({ name: 'recipes', scripts: { test: 'node --test' } }))
  const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' })
  git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Voice'); git('config', 'user.email', 'voice@example.invalid'); git('add', '.'); git('commit', '-qm', 'first')

  const socket = `tc-voice-${process.pid}`
  const app = R.launchApp({ userData, socket, env: { HOME: home, TC_FULL: '', ...(o.env ?? {}) }, args: ['--inspect=0', ...(o.args ?? [])] })
  await app.ready()
  const main = await R.attachMain(app)
  const pages = async () => (await (await fetch(`http://127.0.0.1:${await app.port()}/json/list`)).json()).filter((t) => t.type === 'page')
  const { result: proto } = await main.send('Runtime.evaluate', { expression: `require('electron').Tray.prototype`, includeCommandLineAPI: true })
  const v = {
    app, main, repo, home, userData, socket, js: (x) => app.js(x),
    /* A click on the item, as the menu bar sends it. */
    async tray(event = 'click') {
      const { objects } = await main.send('Runtime.queryObjects', { prototypeObjectId: proto.objectId })
      const r = await main.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: `function (e) { const live = this.filter((t) => { try { return !t.isDestroyed() } catch { return false } }); for (const t of live) t.emit(e); return live.length }`, arguments: [{ value: event }], returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'the click failed')
      return r.result.value
    },
    /* What main says about its windows. `panel` and `app` are by their pages. */
    windows: () => main.js(`Object.fromEntries(require('electron').BrowserWindow.getAllWindows().map((w) => [/panel\\.html/.test(w.webContents.getURL()) ? 'panel' : 'app', { visible: w.isVisible(), focused: w.isFocused(), box: w.getBounds() }]))`),
    inApp: (call) => main.js(`(() => { const e = require('electron'); const w = e.BrowserWindow.getAllWindows().find((x) => !/panel\\.html/.test(x.webContents.getURL())); return (${call})(w, e) ?? null })()`),
    async panel() {
      const at = await R.waitUntil(async () => (await pages()).find((t) => /panel\.html/.test(t.url)) || false, 15000, 100)
      if (!at) throw new Error('the panel has no page')
      const page = await R.cdpClient(at.webSocketDebuggerUrl)
      if (!await R.waitUntil(() => page.js(`document.querySelector('.quick textarea') !== null`).catch(() => false), 15000, 50)) throw new Error('the panel drew nothing')
      return page
    },
    /* The rooms on disk, with what is on the board. */
    stored: () => { try { return JSON.parse(readFileSync(join(userData, 'layout.json'), 'utf8')).workspaces.flatMap((w) => (w.rooms ?? []).map((r) => ({ ...r, items: w.workItems ?? [] }))) } catch { return [] } },
    /* The system's folder window cannot be pressed from here, so the lead's desk is given the folder it was last used in. */
    async folder() {
      await app.js(`window.canvas.workspace.list().then((l) => { localStorage.setItem('tc-lead:' + l.find((x) => x.active).id, ${JSON.stringify(JSON.stringify({ folder: repo }))}); return true })`)
      await app.page.send('Page.reload'); await R.sleep(1500)
      if (!await bar()) throw new Error('the window did not come back')
    },
    async end() { main.close(); const left = await app.quit(); R.killTmux?.(socket); R.cleanup?.(home); return left }
  }
  const bar = () => R.waitUntil(() => app.js(`document.querySelector('.one .z8-prompt textarea') !== null`).catch(() => false), 20000, 150)
  await app.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`)
  if (!await bar()) throw new Error('the One zoom window never opened')
  await R.sleep(1500)
  return v
}
/* As a person types: the field's own setter, so React hears it. */
const typed = (text) => `(() => { const t = document.querySelector('.quick textarea'); t.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })); return true })()`
const press = (word) => `(() => { const b = [...document.querySelectorAll('.quick button')].find((x) => x.textContent.trim() === ${JSON.stringify(word)}); if (b) b.click(); return b !== undefined })()`
module.exports = { openVoiceApp, typed, press, PLAN }
