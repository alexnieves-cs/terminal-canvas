import { useRef, useState } from 'react'
import type { Panel } from '@renderer/panels/panels'
import type { PaletteActions } from '@renderer/palette/commands'
import type { AgentPlanCaller } from '@shared/plan'
import type { AgentBackend } from '@shared/agent-session'
import type { AgentOptions } from '@shared/cost'
import type { SpawnResult } from '@shared/ipc-contract'
import type { PersistedWorkItem } from '@shared/work-items'
import type { ShellChrome } from '../shell/useShellChrome'
import { createCamera } from './camera'
import { EMPTY_SELECTION } from './canvas-constants'
import type { TaskMembership } from './task-members'
import type { Point, Viewport } from './viewport'

/** What running one workflow node answers (useObjectVerbs' `runNodeNow`). */
export type RunNode = (
  node: { key?: string; kind: string; line?: string; url?: string; method?: string },
  caller?: AgentPlanCaller,
  reviewed?: boolean
) => Promise<{ kind: 'ok'; output: string; ms: number } | { kind: 'failed'; reason: string; ms: number }>

/**
 * M1020. THE LATE REFS: refs a block of Canvas is HANDED above the line that
 * fills them. While Canvas was one function those reads were closures and the
 * order did not matter; a block lifted into its own hook is handed its values as
 * an argument, and an argument that names a `const` further down is a TDZ error.
 * So the refs are created here, first, and nothing else about them moved: each
 * is still assigned at the line that always assigned it (search Canvas for
 * `<name>.current =`). Other refs are filled late too and live in the hook that
 * owns them, because nothing above that hook needs them. (One reader got
 * fresher: `setCenterView` asks for a task's members with the current runs, not
 * those of the last page switch.)
 *
 * Read `.current` when the event happens, never while rendering: during a render
 * a late ref still holds the LAST render's value until its own line runs.
 */
export function useLateRefs(saved: Viewport | undefined) {
  /** M1021. The camera, for the life of this canvas. It is not a late ref: it is right from the first line. */
  const [camera] = useState(() => createCamera(saved))
  /** The camera as of now, mid-gesture included. The store's own live view, so nothing fills it. */
  const viewportRef = camera.ref
  /** Filled beside usePaletteActions. */
  const paletteActionsRef = useRef<PaletteActions | null>(null)
  /** Filled where addImageFromPath is made. */
  const addImageRef = useRef<((path: string, world?: Point) => Promise<unknown>) | null>(null)
  /** M73. Filled where beginNewChat is made. */
  const beginNewChatRef = useRef<(opts?: { cwd?: string; title?: string; agentOptions?: AgentOptions; appendSystemPrompt?: string; message?: string; backend?: AgentBackend; teammateId?: string; sandbox?: true; routine?: true }) => Promise<SpawnResult>>(
    async () => ({ kind: 'refused', reason: 'the canvas is not ready' })
  )
  /** Filled by useObjectVerbs. */
  const runNodeRef = useRef<RunNode>(async () => ({ kind: 'failed', reason: 'the canvas is not ready', ms: 0 }))
  const openRequestOfRef = useRef<(panelId: string) => void>(() => {})
  /** Filled right after useShellChrome, on the first render, before any handler can run. */
  const chromeRef = useRef<ShellChrome>(null as unknown as ShellChrome)
  const chromeTransientRef = useRef(false)
  const canvasCoveredRef = useRef(false)
  const shellRef = useRef<HTMLDivElement>(null)
  /** Filled right after useTaskLens. */
  const taskMembershipsRef = useRef<(shown: readonly Panel[], items: readonly PersistedWorkItem[]) => TaskMembership[]>(() => [])
  /** Filled where the selection is made. */
  const selectedIdsRef = useRef<ReadonlySet<string>>(EMPTY_SELECTION)
  return {
    camera, viewportRef, paletteActionsRef, addImageRef, beginNewChatRef, runNodeRef, openRequestOfRef, chromeRef,
    chromeTransientRef, canvasCoveredRef, shellRef, taskMembershipsRef, selectedIdsRef
  }
}
