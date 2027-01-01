import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * M1311. Builds the phone's page into a handful of files the door hands out from
 * memory. Its own small build, not a second window of the app's: the app's first
 * chunk must not change because a phone has a page.
 *
 * `esbuild` is passed in, because this file is bundled into the build's config and run from elsewhere.
 * Returns name to content. `id` names the page, so an old one on a phone can tell.
 */
export async function buildPhonePage(esbuild, root = join(dirname(fileURLToPath(import.meta.url)), '../..')) {
  const here = join(root, 'src/phone')
  const { outputFiles } = await esbuild.build({
    absWorkingDir: root, entryPoints: { page: join(here, 'main.tsx') }, outdir: join(root, 'out/phone'), bundle: true, write: false, minify: true,
    // Safari on a phone that still gets updates.
    target: ['safari16.4', 'chrome111'], format: 'iife', jsx: 'automatic', legalComments: 'none',
    loader: { '.woff2': 'file' }, assetNames: '[name]', define: { 'process.env.NODE_ENV': '"production"' },
    alias: { '@shared': join(root, 'src/shared'), '@renderer': join(root, 'src/renderer') }
  })
  const files = new Map(outputFiles.map((f) => [basename(f.path), Buffer.from(f.contents)]))
  files.set('index.html', readFileSync(join(here, 'index.html')))
  files.set('icon.svg', readFileSync(join(here, 'icon.svg')))
  const id = createHash('sha256')
  for (const name of [...files.keys()].sort()) id.update(name).update(files.get(name))
  const called = id.digest('hex').slice(0, 16)
  files.set('index.html', Buffer.from(files.get('index.html').toString().replaceAll('PAGE_ID', called)))
  files.set('id', Buffer.from(called))
  return files
}
