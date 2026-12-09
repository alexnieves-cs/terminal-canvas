/* M825 (ST1). The landing page's one script: point the download button at
   the right .dmg, and put a copy button on the Homebrew line and the install
   commands. Same origin, `script-src 'self'`, nothing inline or remote, and
   textContent only. Without it the button opens the release page, which has
   both builds, and the commands can still be selected and copied.

   WHICH CHIP. A browser does not simply say. In order:
   1. Chromium's client hints (`getHighEntropyValues(['architecture'])`)
      answer 'arm' or 'x86' outright.
   2. Otherwise the WebGL renderer string: on Apple Silicon, Safari and
      Firefox both name an "Apple M…" or "Apple GPU"; an Intel Mac names
      Intel, AMD or NVIDIA.
   3. Otherwise we do not guess. The button keeps the release page, because a
      wrong .dmg is worse than one more click. Safari's user agent says
      "Intel Mac OS X" on every Mac, so it is never read for the chip. */
;(() => {
  'use strict'
  const REPO = 'https://github.com/alexnieves-cs/terminal-canvas'
  // Stable asset names, uploaded beside the versioned ones by release.yml, so /latest/download/ always resolves.
  const DMG = { arm: `${REPO}/releases/latest/download/Terminal-Canvas-arm64.dmg`, x86: `${REPO}/releases/latest/download/Terminal-Canvas-x64.dmg` }
  const NAME = { arm: 'Apple Silicon', x86: 'Intel' }

  const isMac = /Macintosh|Mac OS X/.test(navigator.userAgent) && !/iPhone|iPad/.test(navigator.userAgent) && navigator.maxTouchPoints < 2

  function fromWebGL() {
    try {
      const gl = document.createElement('canvas').getContext('webgl')
      if (gl === null) return null
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      const renderer = String(ext === null ? gl.getParameter(gl.RENDERER) : gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
      if (/Apple (M\d|GPU)/i.test(renderer)) return 'arm'
      if (/Intel|AMD|Radeon|NVIDIA/i.test(renderer)) return 'x86'
    } catch { /* no WebGL: no answer */ }
    return null
  }

  async function chip() {
    const hints = navigator.userAgentData
    if (hints !== undefined && typeof hints.getHighEntropyValues === 'function') {
      try {
        const { architecture } = await hints.getHighEntropyValues(['architecture'])
        if (architecture === 'arm' || architecture === 'x86') return architecture
      } catch { /* fall through */ }
    }
    return fromWebGL()
  }

  async function pickDownload() {
    const button = document.getElementById('download')
    const note = document.getElementById('download-note')
    if (button === null || note === null || !isMac) return
    const which = await chip()
    if (which === null) return
    const other = which === 'arm' ? 'x86' : 'arm'
    button.href = DMG[which]
    button.textContent = `Download for ${NAME[which]}`
    // The other build stays one click away: the guess can be wrong, and a person may be downloading for another Mac.
    note.replaceChildren()
    const link = document.createElement('a')
    link.href = DMG[other]
    link.textContent = `the ${NAME[other]} build`
    const install = document.createElement('a')
    install.href = '#install'
    install.textContent = 'one extra step'
    note.append('Not this Mac? Get ', link, '. The build is not signed yet, so the first launch needs ', install, '.')
  }

  function copyButtons() {
    for (const pre of document.querySelectorAll('.brew__line, .install pre')) {
      const code = pre.querySelector('code') ?? pre
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'copy'
      button.textContent = 'Copy'
      button.setAttribute('aria-label', 'Copy this command')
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
  }

  copyButtons()
  pickDownload()
})()
