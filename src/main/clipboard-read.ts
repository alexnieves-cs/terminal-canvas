/**
 * M802. Electron 44 rebuilt `clipboard` on the W3C Clipboard API: every read
 * is a Promise, and `readImage()` is gone (an image is a `ClipboardItem` with
 * an `image/png` Blob). Two traps came with it, both silent:
 *
 * - `webContents.send(channel, clipboard.readText())` now sends a PROMISE,
 *   which IPC cannot clone. The paste menu item threw in the click handler and
 *   nothing reached the canvas, with no error a person could see.
 * - A sync caller of a removed `readImage()` is a type error, but a caller
 *   that awaits nothing and checks `isEmpty()` on whatever comes back is not.
 *
 * So every main-process read goes through here and is awaited. Takes the
 * clipboard as a parameter (structurally), so plain node can drive it with a
 * fake (`verify:file clipboard.read.1`); main and the panels harness pass
 * Electron's own.
 */
export interface ClipboardReader {
  readText(): Promise<string>
  read(): Promise<Array<{ readonly types: readonly string[]; getType(type: string): Promise<unknown> }>>
}

/** The clipboard's text, or '' when there is none or the read fails. */
export async function readClipboardText(clipboard: ClipboardReader): Promise<string> {
  try { return await clipboard.readText() } catch { return '' }
}

/**
 * The first `image/png` on the clipboard as bytes, or null when there is no
 * image (or the read fails: a paste with nothing to paste is `empty`, never
 * an error dialog).
 */
export async function readClipboardPng(clipboard: ClipboardReader): Promise<Buffer | null> {
  try {
    const items = await clipboard.read()
    const item = items.find((i) => i.types.includes('image/png'))
    if (item === undefined) return null
    const blob = await item.getType('image/png') as { arrayBuffer(): Promise<ArrayBuffer> }
    const bytes = Buffer.from(await blob.arrayBuffer())
    return bytes.length === 0 ? null : bytes
  } catch {
    return null
  }
}
