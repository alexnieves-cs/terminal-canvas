/**
 * The `tc` object the kit runtime puts on every kit page (see tc-kit.ts).
 * A kit uses it as a global. Every kit under src/web/studio/kits gets these
 * types from here through the web typecheck; a second copy beside panel.ts
 * would declare `tc` twice.
 */
interface TcKit {
  /** Called with each value that arrives on an input port. */
  input(port: string, fn: (value: unknown) => void): void
  /** Sends a value out of an output port. Transfer ImageBitmaps and buffers. */
  send(port: string, value: unknown, transfer?: Transferable[]): void
  /** A command people and agents can run: `tc <space> <name> args...`, where the space is the part before the dot in kit.json's verbs. Return the reply text, or a promise of it; the host waits 2 s. */
  verb(name: string, fn: (args: string[]) => string | void | Promise<string | void>): void
  /** A few words for the panel header, such as "live" or "waiting for frames". */
  status(text: string): void
  /** The panel body size in CSS pixels. */
  size: { w: number; h: number }
  onResize(fn: (w: number, h: number) => void): void
  /** True while the panel is off screen with nothing live downstream: stop drawing. */
  onPause(fn: (paused: boolean) => void): void
  /** Call once your inputs and verbs are registered. */
  ready(): void
  paused: boolean
  /** This kit's name, from kit.json. */
  kit: string
}
declare const tc: TcKit

// Data a kit imports; the build inlines it (docs/kits.md, The folder).
declare module '*.txt' { const text: string; export default text }
declare module '*.csv' { const text: string; export default text }
declare module '*.bin' { const bytes: Uint8Array; export default bytes }
declare module '*.glb' { const bytes: Uint8Array; export default bytes }
