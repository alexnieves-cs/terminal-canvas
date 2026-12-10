/* M886 (IN6). The Linux PREVIEW build: an AppImage and a .deb, x64.
 *
 * Its own file beside builder-config.cjs, and import-free for the same reason
 * (verify:linux requires it in plain node). electron-builder.config.cjs adds
 * it under `linux`, which electron-builder reads only when it builds on Linux,
 * so the Mac build and everything verify:package pins are untouched.
 *
 * A PREVIEW: linux-preview.yml builds both on every run and keeps them as
 * workflow artifacts. Nothing here publishes; release.yml does not build Linux
 * until the user-ready plan says so (docs/guide/linux.md says what works). */
'use strict'

function linuxConfig() {
  return {
    target: [
      { target: 'AppImage', arch: ['x64'] },
      { target: 'deb', arch: ['x64'] }
    ],
    // The binary's name on PATH and in /opt, lower case and without a space:
    // `terminal-canvas`, which is also what linux-preview.yml launches.
    executableName: 'terminal-canvas',
    // The freedesktop menu category the app is filed under.
    category: 'Development',
    // A 1024px PNG; electron-builder makes the icon sizes a desktop asks for.
    icon: 'build/icon.png',
    synopsis: 'An infinite canvas for agents, terminals and their work',
    // A .deb must name a maintainer with an address. The public GitHub
    // no-reply address, so no personal address is written into a package.
    maintainer: 'Alex Nieves <168600667+alexnieves-cs@users.noreply.github.com>',
    artifactName: 'Terminal-Canvas-${version}-linux-${arch}.${ext}',
    desktop: { entry: { StartupWMClass: 'Terminal Canvas' } }
  }
}

/* The .deb's own options (electron-builder reads them from a top-level `deb`).
   tmux keeps sessions alive across a quit and git drives every review; both
   are how the Mac build is used, so they are recommended, never required: the
   app runs a plain shell without tmux and says so on the setup card. */
function debConfig() {
  return { recommends: ['tmux', 'git'] }
}

module.exports = { linuxConfig, debConfig }
