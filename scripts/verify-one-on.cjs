// suite: electron
/* M1407. THE ONE ZOOM WINDOW IS WHAT THE APP OPENS TO.

   Everything else launches with TC_ONE_ZOOM=0 or turns the switch on itself, so
   nothing would notice a launch where a person gets neither. This is that
   launch: a clean machine, nothing set, and then the way to the canvas and back. */
'use strict'
const R = require('./lib/real-app.cjs')
const W = require('./lib/first-run-walk.cjs')

let failed = 0
const ok = (name, cond, detail) => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`) }
const SEEN = `JSON.stringify({ one: document.querySelector('.one') !== null, covered: document.body.dataset.oneZoom !== undefined, app: document.elementFromPoint(innerWidth / 2, 20)?.closest('.app') != null, said: document.querySelector('[data-sonner-toaster]')?.innerText ?? '' })`

void (async () => {
  const machine = W.cleanMachine('one-on')
  const socket = `one-on-${process.pid}`
  const launch = async () => {
    const app = R.launchApp({ userData: machine.userData, socket, env: W.walkEnv(machine, { TC_ONE_ZOOM: '' }), args: ['--inspect=0'] })
    await app.ready()
    return app
  }
  const seen = async (app) => JSON.parse(await app.js(SEEN))
  const until = async (app, want) => { let s; await R.waitUntil(async () => { s = await seen(app); return want(s) }, 20000, 100); return s }
  let app
  try {
    app = await launch()
    let s = await until(app, (x) => x.one && x.covered)
    const first = await R.waitUntil(() => app.js(`document.querySelector('.one')?.innerText.includes('See a practice room') ?? false`), 20000, 100)
    ok('one-on.first.1 somebody who has never opened the app lands on the floor, with the first card', s.one && s.covered && first, s)

    const main = await R.attachMain(app)
    const view = (label, press) => main.js(`(() => { const i = require('electron').Menu.getApplicationMenu().items.find((m) => m.label === 'View').submenu.items.find((m) => m.label === ${JSON.stringify(label)}); ${press ? 'i.click();' : ''} return i.checked })()`)
    ok('one-on.menu.1 the View menu says which of the two is open', await view('Your Rooms') === true && await view('The Canvas') === false)

    await app.js(`document.querySelector('.one__leave').click()`)
    s = await until(app, (x) => !x.one && x.said.includes('Your Rooms'))
    ok('one-on.leave.1 "Back to the canvas" shows the canvas, and says how to come back, and nothing of work when there is none', !s.one && !s.covered && s.app && s.said.includes('To see your rooms: View, then Your Rooms') && !s.said.includes('goes on'), s)
    ok('one-on.menu.2 and the menu follows', await view('Your Rooms') === false && await view('The Canvas') === true)
    main.close()
    await app.quit()

    app = await launch()
    await R.sleep(1500)
    s = await seen(app)
    ok('one-on.leave.2 the next launch opens to the canvas too', !s.one && !s.covered, s)
    const again = await R.attachMain(app)
    await again.js(`require('electron').Menu.getApplicationMenu().items.find((m) => m.label === 'View').submenu.items.find((m) => m.label === 'Your Rooms').click()`)
    s = await until(app, (x) => x.one && x.covered)
    ok('one-on.menu.3 View, then Your Rooms, goes back', s.one && s.covered, s)
    await again.js(`require('electron').Menu.getApplicationMenu().items.find((m) => m.label === 'View').submenu.items.find((m) => m.label === 'The Canvas').click()`)
    s = await until(app, (x) => !x.one && x.said.includes('To see your rooms'))
    ok('one-on.leave.3 View, then The Canvas, says it as well', !s.one && s.said.includes('To see your rooms'), s)
    await app.js(`(() => { const b = document.querySelector('.shell__view-trigger'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); return true })()`)
    await R.waitUntil(() => app.js(`!document.querySelector('.shell__view-menu').hidden`), 5000, 50)
    await app.js(`document.querySelector('[data-view-rooms]').click()`)
    s = await until(app, (x) => x.one && !x.said.includes('This is the canvas'))
    ok('one-on.menu.4 the View menu on the canvas goes back too, and what was said on the way out is taken back', s.one && !s.said.includes('This is the canvas'), s)
    again.close()
  } catch (e) { ok('one-on.ran', false, e.stack) }
  finally { if (app) await app.quit(); R.cleanup(machine.userData, socket) }
  // Read as text: the flash is a frame, and a run that looks for one that is not there passes on a slow machine too.
  const labs = require('node:fs').readFileSync(require('node:path').join(R.ROOT, 'src/renderer/labs/useLabs.ts'), 'utf8')
  ok('one-on.flash.1 until the settings are read the window is off, so somebody on the canvas never sees it come and go', /let off[^\n]*labsOff\(\(\) => undefined\), 'oneZoom'\]/.test(labs))
  console.log(failed === 0 ? 'all checks passed' : `${failed} checks failed`)
  process.exit(failed === 0 ? 0 : 1)
})()
