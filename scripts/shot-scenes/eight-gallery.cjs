/* The One zoom gallery, for a fresh-context critic: npm run shot with
   SHOT_ONLY=eight-floor-light,eight-floor-dark,eight-parts-light,eight-parts-dark
   Its own window: these parts are not on any screen of the app until wave 1. */
'use strict'
const { join } = require('node:path')
const { writeFileSync } = require('node:fs')
const { openGallery } = require('../lib/eight-gallery.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let opened = null

const scene = (view, theme, intent) => ({
  name: `eight-${view}-${theme}`,
  intent,
  async run(kit) {
    const { BrowserWindow } = require('electron')
    opened ??= openGallery()
    const gallery = await opened
    const win = new BrowserWindow({ width: 1440, height: view === 'parts' ? 2500 : 900, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false } })
    // A hidden window is hardly drawn at all on Linux, and the picture is of its first frame.
    win.showInactive()
    try {
      await win.loadURL(gallery.url(`plain&view=${view}&theme=${theme}`))
      await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)')
      await sleep(2500)
      writeFileSync(join(kit.out, `eight-${view}-${theme}.png`), (await win.webContents.capturePage()).toPNG())
    } finally { win.destroy() }
  }
})
module.exports = [
  scene('floor', 'light', 'the first screen of docs/eight/prototype/, made of the shipped parts: open paper, colour only where agents work, big round shapes'),
  scene('floor', 'dark', 'the same screen in the dark: black paper with colour in it, never grey, text readable everywhere'),
  scene('parts', 'light', 'every part in every state: each state told by shape or sign as well as by colour'),
  scene('parts', 'dark', 'every part in every state, dark')
]
