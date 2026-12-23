/**
 * M1042. In the app a paste is a menu command: it arrives as `edit:paste` from main,
 * never as a browser paste, and the browser's clipboard holds no files. Text is
 * already served into whatever field is focused (`canvas/draft-focus.ts`), so this
 * is only the other half: a paste with no text asks main for the picture.
 */
export interface Pasteboard {
  /** A paste that carried no text. Returns how to stop listening. */
  onWordless(listener: () => void): () => void
  picture(): Promise<File | { refused: string } | null>
}

/** The app's. Absent in a plain browser, where a pasted file arrives on the event itself. */
export function appPasteboard(): Pasteboard | undefined {
  const app = window.canvas
  if (app?.edit === undefined || app.agentSession === undefined) return undefined
  return {
    onWordless: (listener) => app.edit.onPaste((text) => { if (text === '') listener() }),
    picture: async () => {
      const image = await app.agentSession.clipboardImage()
      if (image === null || 'refused' in image) return image
      const bytes = Uint8Array.from(atob(image.base64), (c) => c.charCodeAt(0))
      return new File([bytes], `Pasted picture.${image.mediaType.split('/')[1] ?? 'png'}`, { type: image.mediaType })
    }
  }
}
