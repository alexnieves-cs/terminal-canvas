import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { DoorPage } from './phone-door'

/**
 * M1311. The phone's page, as the build left it beside this bundle
 * (`src/phone/build.mjs`). Read whole into memory once: a request is then a lookup
 * by exact name, and no path from the network ever touches the disk.
 */
const TYPE: Record<string, DoorPage['type']> = { '.html': 'html', '.js': 'js', '.css': 'css', '.png': 'png', '.svg': 'svg', '.woff2': 'woff2' }

export function readPhonePages(dir: string): { id: string; files: ReadonlyMap<string, DoorPage> } {
  const files = new Map<string, DoorPage>()
  let id = ''
  for (const name of readdirSync(dir)) {
    const type = TYPE[extname(name)]
    if (type !== undefined) files.set(name === 'index.html' ? '/' : `/${name}`, { type, body: readFileSync(join(dir, name)) })
    else if (name === 'id') id = readFileSync(join(dir, name), 'utf8')
  }
  return { id, files }
}
