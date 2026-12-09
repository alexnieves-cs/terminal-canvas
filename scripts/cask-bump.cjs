#!/usr/bin/env node
/* M706. Write a release's version and per-chip sha256 into the Homebrew cask.

   Usage: node scripts/cask-bump.cjs <version> <SHA256SUMS.txt>

   WHY THE CASK IS PINNED. Until 6.2.0 the cask said `version :latest` and
   `sha256 :no_check`, pointing at the versionless DMGs, so it never needed an
   edit. The cost was that plain `brew upgrade` skips such a cask: Homebrew
   cannot tell an installed `latest` from a newer one, so only `--greedy`
   upgraded, and nobody types that. A pinned version is what `brew outdated`
   compares, and a pinned hash is what `brew install` checks the download
   against. release.yml's publish job runs this after the release exists and
   pushes the result to main, so the tap moves with each release.

   It rewrites three lines and refuses anything else: the `version` line, and
   the `sha256 arm: ..., intel: ...` line from the VERSIONED names in the sums
   file (`Terminal-Canvas-<version>-arm64.dmg`, `-x64.dmg`). A sums file
   missing either name is an error, never a cask with one stale hash.
   verify:package cask.3 runs it against a sample. */
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

function bump(cask, version, sums) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`not a version: ${version}`)
  const hashOf = (arch) => {
    const name = `Terminal-Canvas-${version}-${arch}.dmg`
    const line = sums.split('\n').find((l) => l.trim().endsWith(` ${name}`) || l.trim().endsWith(`*${name}`))
    const hash = line && line.trim().split(/\s+/)[0]
    if (!hash || !/^[0-9a-f]{64}$/.test(hash)) throw new Error(`no sha256 for ${name} in the sums file`)
    return hash
  }
  const arm = hashOf('arm64')
  const intel = hashOf('x64')
  const versionLine = /^  version "[^"]*"$/m
  const shaLine = /^  sha256 arm: {3}"[0-9a-f]{64}",\n {9}intel: "[0-9a-f]{64}"$/m
  if (!versionLine.test(cask) || !shaLine.test(cask)) throw new Error('the cask has no pinned version and sha256 lines to rewrite')
  return cask
    .replace(versionLine, `  version "${version}"`)
    .replace(shaLine, `  sha256 arm:   "${arm}",\n         intel: "${intel}"`)
}

module.exports = { bump }

if (require.main === module) {
  const [version, sumsPath] = process.argv.slice(2)
  if (!version || !sumsPath) { console.error('usage: node scripts/cask-bump.cjs <version> <SHA256SUMS.txt>'); process.exit(2) }
  const path = join(__dirname, '..', 'Casks', 'terminal-canvas.rb')
  writeFileSync(path, bump(readFileSync(path, 'utf8'), version.replace(/^v/, ''), readFileSync(sumsPath, 'utf8')))
  console.log(`Casks/terminal-canvas.rb is now ${version.replace(/^v/, '')}`)
}
