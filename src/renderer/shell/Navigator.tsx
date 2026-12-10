import { memo, useEffect, useMemo, useState, type JSX, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import type { RailRow } from './rail-rows'
import type { RailWorkspace } from './rail-sections'
import type { FileRow } from './file-tree-model'
import type { NavigatorPane } from './useShellChrome'
import { RailPanelRow } from './RailPanelRow'
import { RailWorkspaceRow } from './RailWorkspaceRow'
import type { RailRun } from './rail-sections'
import { FileTree } from './FileTree'
import { VaultPane, type VaultPaneProps } from './VaultPane'
import { IntegrationsPane, type IntegrationsPaneProps } from './IntegrationsPane'
import { TeammatesPane, type TeammatesPaneProps } from './TeammatesPane'
import { BoardPane, type BoardPaneProps } from './BoardPane'
import { SkillsPane, type SkillsPaneProps } from './SkillsPane'
import { shellControl } from './shell-control'
import { ChevronDown, ChevronLeft, ChevronRight, Plus, Lanes, Grid, Layers } from '@renderer/icons'
import type { TaskMemberReason } from '@renderer/canvas/task-members'
import { EmptyState } from './EmptyState'
import { BAY_GROUPS, PANEL_FILTERS, type PanelFilter } from '@renderer/panels/panel-state'
import { bayGroups, useBayVersion } from './bay-groups'
import type { RailAttention, PendingApproval } from './rail-sections'
import { agoWords } from '@shared/time-ago'

export interface NavigatorProps {
  navigator: NavigatorPane
  /** M303. The inbox: what is waiting on the person (Resume work today),
   *  at the head of the Panels pane rather than floating over the canvas. */
  inbox?: ReactNode
  onToggle: () => void
  /** M279. Mousedown on the pane's right-edge handle; Canvas owns the drag (it holds `shellRef`). */
  onResizeHandleDown?: (event: ReactMouseEvent) => void
  // Workspaces
  workspaces: RailWorkspace[]
  /** M79. Runs, newest first, with Run again. */
  runs: Array<RailRun & { note?: string }>
  onRunAgain: (id: string) => void
  onSwitchWorkspace: (id: string) => void
  /** Decision queue. A workspace's waiting count lands on its longest-waiting request. */
  onJumpWaitingWorkspace?: (id: string) => void
  onCreateWorkspace: () => void
  /** M835. The empty Panels list's verb: New task, what ⌘N in its sentence does. Optional: an older caller draws the sentence alone. */
  onNewTask?: () => void
  /** M835. The empty Board's verb, the palette's Add a task to the board… door. */
  onAddBoardTask?: () => void
  onRenameWorkspace: (id: string, currentName: string) => void
  onDeleteWorkspace: (id: string, name: string, panelCount: number) => void
  // Panels
  rows: RailRow[]
  /** M173. The gesture hints not yet seen, rendered in the empty state (the strip that carried them is gone). */
  hints?: ReadonlyArray<{ id: string; text: string }>
  /** M396. Shapes on the canvas — never rows (D8); the empty list says so rather than reading as an empty canvas. */
  shapeCount?: number
  selectedId: string | null
  onGoToPanel: (id: string) => void
  onStartPanel: (id: string) => void
  /** M66. While merged, every start control is disabled with its reason. */
  merged?: boolean
  onClosePanel: (id: string) => void
  // Files
  treeRootPath: string | null
  treeRootLabel: string | null
  /** M68. The selected panel the tree is rooted on, by its label. */
  treeRootPanel: string | null
  /** M68. The Workspaces pane's door to the merged view. */
  onToggleMerged: () => void
  /** M93. The layout time machine: snapshots of saves, newest first; null = not asked yet, [] = none. */
  snapshots?: readonly { at: number; panels: number; workspaces: number }[] | null
  onRestoreSnapshot?: (at: number) => void
  treeRows: FileRow[]
  treeRootPending: boolean
  treeEmptyReason: string
  onToggleDir: (path: string) => void
  onInsertPath: (path: string) => void
  onRefreshTree: () => void
  /** M83. The Files pane's memory door and its named reason. */
  onOpenMemory: () => void
  memoryReason?: string
  /** M85. The vault pane's model — its own three states, built by Canvas. */
  vault: VaultPaneProps
  /** M89. The integrations page's model. */
  integrations: IntegrationsPaneProps
  /** M100. The roster pane's model. */
  teammates: TeammatesPaneProps
  /** M116. The board pane's model. */
  board: BoardPaneProps
  /** M127. The skills pane's model. */
  skills: SkillsPaneProps
  /**
   * M270. When a task lens is on, group the panels list by role in that task
   * rather than by kind. Absent: kind groups (browser/memory still Files).
   */
  taskMemberReason?: (panelId: string) => TaskMemberReason | undefined
  /**
   * M700 (Strip bay). What waits on the person, by panel: a conversation's
   * permission request becomes its strip's ask band. Memo'd upstream on its
   * signature (useRailModels), so it moves only when a request does.
   */
  asks?: readonly RailAttention[]
  onAnswer?: (panelId: string, requestId: string, allow: boolean) => void
  /** M700. The selected panel's folder, for its strip's sheet. A string, so the memo holds. */
  selectedFolder?: string
  onHandOffPanel?: (id: string) => void
  onRestartPanel?: (id: string) => void
}

/** M700. Pause is the palette's interrupt; a module function so the row's prop is stable. */
const pauseAgent = (id: string): void => { void window.canvas.agentSession.interrupt(id) }

/**
 * M46. The navigator: ONE pane at a time, the whole column tall.
 *
 * The rail used to render three sections unconditionally, each capped at a
 * third of one column forever, and a fourth had nowhere to go. Now the dock
 * chooses which of Panels, Workspaces or Files fills the column, and each
 * list gets the full height. Attention moved to the dock (a badge plus a
 * popover); the rail's third copy of a fact the canvas already carries twice
 * (edge pips, Cmd+J) is gone.
 *
 * Presentational by construction, like the rail it replaces: every prop is
 * derived data or a CanvasActions member, memo'd, and EVERY row array it
 * takes is frozen on a signature by Canvas — an unfrozen array here defeats
 * the memo at 60Hz during a drag, invisibly on a four-panel canvas.
 *
 * Always MOUNTED. Collapsing is a width change on the grid column (or, at
 * Compact, the drawer class), never an unmount — the rows stay reconciled
 * while invisible, which is why they need the signature freeze rather than a
 * memo keyed on the open state.
 *
 * The class names are the M8a rail's, kept on purpose: `.shell__rail`,
 * `.shell__rail-toggle`, `.rail-list--panels`, `.rail-list--workspaces`, and
 * the Files pane keeps `.shell__tree` around its own header and list, so
 * every check that reads them still finds the surface it means.
 */
function NavigatorImpl(props: NavigatorProps): JSX.Element {
  const { navigator, onToggle } = props
  const [filter, setFilter] = useState<PanelFilter>('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  // M700 (Strip bay). Moves only when a row changes bay group (bay-groups.ts),
  // never on a bell that leaves every row where it was.
  const bayVersion = useBayVersion()
  const askOf = useMemo(() => {
    const map = new Map<string, PendingApproval>()
    for (const a of props.asks ?? []) if (a.approval !== undefined) map.set(a.id, a.approval)
    return map
  }, [props.asks])
  useEffect(() => {
    let live = true
    const read = (): void => {
      void window.canvas.settings.list().then((rows) => {
        if (!live) return
        const value = rows.find((row) => row.id === 'shell.collapsedRailGroups')?.value
        const known: string[] = ['agents', 'files', 'reviews', 'work', 'workflows', 'capabilities', 'doing', 'review', 'watching', 'related', 'elsewhere', ...BAY_GROUPS.map((g) => g.id)]
        if (Array.isArray(value)) setCollapsed(new Set(value.filter((id): id is string => typeof id === 'string' && known.includes(id))))
      })
    }
    read()
    const off = window.canvas.settings.onChanged(read)
    return () => { live = false; off() }
  }, [])
  const toggleGroup = (id: string): void => {
    const next = new Set(collapsed)
    if (next.has(id)) next.delete(id); else next.add(id)
    setCollapsed(next)
    void window.canvas.settings.set('shell.collapsedRailGroups', [...next])
  }
  const title = navigator === 'files' ? 'Files' : navigator === 'vault' ? 'Notes' : navigator === 'integrations' ? 'Connections' : navigator === 'teammates' ? 'Teammates' : navigator === 'board' ? 'Board' : navigator === 'skills' ? 'Skills' : navigator === 'workspaces' ? 'Workspaces' : 'Panels'
  return (
    <aside className="shell__rail" aria-label="Navigator" data-navigator={navigator}>
      {/* M279. Resize from the edge that borders the canvas — the inspector's handle, mirrored. */}
      {props.onResizeHandleDown !== undefined && <div className="navigator__resize-handle" onMouseDown={props.onResizeHandleDown} title="Drag to resize the navigator" />}
      {navigator === 'skills' ? (
        <SkillsPane {...props.skills} onToggle={onToggle} />
      ) : navigator === 'board' ? (
        <BoardPane {...props.board} onAddTask={props.onAddBoardTask} onToggle={onToggle} />
      ) : navigator === 'teammates' ? (
        <TeammatesPane {...props.teammates} onToggle={onToggle} />
      ) : navigator === 'integrations' ? (
        <IntegrationsPane {...props.integrations} onToggle={onToggle} />
      ) : navigator === 'vault' ? (
        <VaultPane {...props.vault} onToggle={onToggle} />
      ) : navigator === 'files' ? (
        <FileTree
          onToggle={onToggle}
          rootPath={props.treeRootPath}
          rootLabel={props.treeRootLabel}
          rootPanel={props.treeRootPanel}
          rows={props.treeRows}
          rootPending={props.treeRootPending}
          emptyReason={props.treeEmptyReason}
          onToggleDir={props.onToggleDir}
          onInsertPath={props.onInsertPath}
          onRefresh={props.onRefreshTree}
          onOpenMemory={props.onOpenMemory}
          memoryReason={props.memoryReason}
        />
      ) : (
        <>
          <div className="shell__region-title shell__region-title--action navigator__header">
            <span>{title}</span>
            <span className="navigator__header-actions">
              {navigator === 'workspaces' && (
                <button
                  type="button"
                  className="shell__region-add icon-button"
                  title="New workspace"
                  aria-label="New workspace"
                  {...shellControl(props.onCreateWorkspace)}
                >
                  <Plus />
                </button>
              )}
              {/* The way back for a user who does not know ⌘\: stays with
                  the pane it collapses. */}
              <button
                type="button"
                className="shell__rail-toggle icon-button"
                title={`Hide ${title} (⌘\\)`}
                aria-label={`Hide ${title}`}
                {...shellControl(onToggle)}
              >
                <ChevronLeft />
              </button>
            </span>
          </div>
          {navigator === 'workspaces' ? (
            <ul className="rail-list rail-list--workspaces" aria-label="Workspaces">
              {props.workspaces.length === 0 ? (
                // Reachable: the list is empty at mount until the first
                // reloadWorkspaces() resolves. A header with a void under it
                // reads as a broken list.
                <li className="rail-empty"><EmptyState id="workspaces" glyph={<Layers />} onVerb={props.onCreateWorkspace} /></li>
              ) : (
                props.workspaces.map((row) => (
                  <RailWorkspaceRow
                    key={row.id}
                    row={row}
                    onSwitch={props.onSwitchWorkspace}
                    {...(props.onJumpWaitingWorkspace === undefined ? {} : { onJumpWaiting: props.onJumpWaitingWorkspace })}
                    onRename={props.onRenameWorkspace}
                    onDelete={props.onDeleteWorkspace}
                  />
                ))
              )}
              {/* M68. The merged view's door lives with the workspaces it
                  shows, not only in the top bar: a pressed toggle, the same
                  verb the bar's button runs. */}
              <li className="rail-row rail-row--door" data-rail-merged>
                <button
                  type="button"
                  className="rail-row__main"
                  aria-pressed={props.merged === true}
                  title={props.merged ? 'Back to this workspace' : 'Every workspace at once, read-only'}
                  {...shellControl(props.onToggleMerged)}
                >
                  <span className="rail-row__kind" aria-hidden="true"><Lanes /></span>
                  <span className="rail-row__label">merged view</span>
                  <span className="rail-row__tail">{props.merged ? 'on · read-only' : 'all workspaces'}</span>
                </button>
              </li>
              {/* M79. Runs: one execution of a subgraph each, newest first. */}
              <li className="rail-row rail-row--heading" data-rail-runs-heading><span className="shell__region-title">Runs</span></li>
              {props.runs.length === 0 ? (
                <li className="rail-empty"><EmptyState id="runs" attrs={{ 'data-rail-runs-empty': '' }} /></li>
              ) : props.runs.map((run) => (
                <li key={run.id} className="rail-row rail-run" data-rail-run={run.id} data-run-outcome={run.outcome}>
                  {/* Two lines: the name owns the first, the facts and the verb the second. */}
                  <span className="rail-row__label rail-run__name">{run.name}</span>
                  <div className="rail-run__main">
                    {/* The facts truncate first; the state word never does. */}
                    <span className="rail-run__facts">{run.facts}</span>
                    <span className="rail-run__word" data-tone={run.tone}>{run.outcome}</span>
                    <button type="button" className="rail-row__verb" data-rail-run-again={run.id} disabled={!run.runAgain.enabled}
                      title={run.runAgain.enabled ? 'Restart this run\'s roots in order' : run.runAgain.reason}
                      {...shellControl(() => { if (run.runAgain.enabled) props.onRunAgain(run.id) })}>Run again</button>
                  </div>
                  {run.note !== undefined && <span className="rail-run__note" data-rail-run-note>{run.note}</span>}
                </li>
              ))}
                          {/* M93. HISTORY: the last saves, restored as a NEW workspace so the
                  current one is never overwritten and reset stays final. Three
                  states: not asked, none yet, a list. */}
              <li className="rail-row rail-row--heading" data-rail-snapshots><span className="shell__region-title">History</span></li>
              {props.snapshots === null || props.snapshots === undefined ? (
                <li className="rail-empty">reading…</li>
              ) : props.snapshots.length === 0 ? (
                <li className="rail-empty"><EmptyState id="snapshots" attrs={{ 'data-rail-snapshots-empty': '' }} /></li>
              ) : props.snapshots.map((snap) => (
                <li key={snap.at} className="rail-row rail-snapshot" data-rail-snapshot={snap.at}>
                  <span className="rail-row__label" title={new Date(snap.at).toLocaleString()}>{ago(snap.at)} · {snap.workspaces} workspace{snap.workspaces === 1 ? '' : 's'} · {snap.panels} panel{snap.panels === 1 ? '' : 's'}</span>
                  <button type="button" className="rail-row__action rail-snapshot__restore" data-rail-snapshot-restore
                    disabled={props.merged === true}
                    title={props.merged === true ? 'the merged view is read-only; leave it to restore' : 'Restore this save as a new workspace beside the current one'}
                    {...shellControl(() => props.onRestoreSnapshot?.(snap.at))}>Restore</button>
                </li>
              ))}
            </ul>
          ) : (
            <>
            {props.inbox}
            <div className="navigator__filters" role="group" aria-label="Filter panels">
              {PANEL_FILTERS.map(({ id, label }) => (
                <button key={id} type="button" className={filter === id ? 'navigator__filter navigator__filter--on' : 'navigator__filter'}
                  aria-pressed={filter === id} {...shellControl(() => setFilter(id))}>{label}</button>
              ))}
            </div>
            <ul className="rail-list rail-list--panels" aria-label="Panels" data-rail-filter={filter}>
              {props.rows.length === 0 ? (
                // M46 (spec §8.3). The one section that rendered NOTHING when
                // empty; every unconditionally rendered list owes an empty
                // state, and this one names the way out.
                <li className="rail-empty">
                  {(props.shapeCount ?? 0) > 0
                    ? <EmptyState id="panels-shapes" glyph={<Grid />} onVerb={props.onNewTask} />
                    : <EmptyState id="panels" glyph={<Grid />} onVerb={props.onNewTask} />}
                  {/* M173. The hints live here now, one sentence each, each gone for good once its gesture was used (`hints.seen`). */}
                  {(props.hints ?? []).length > 0 && (
                    <ul className="rail-hints" data-rail-hints>
                      {(props.hints ?? []).map((h) => <li key={h.id} className="rail-hint" data-hint={h.id}>{h.text}</li>)}
                    </ul>
                  )}
                </li>
              ) : (() => {
                /* M171. THE RAIL AS PLACES: rows under quiet headings by what they
                   are, with counts. A heading is never a `.rail-row` (empty.1
                   counts rows) and never renders over nothing (railGroups).
                   M270: when a task lens is lit, headings are the panel's role
                   in that task — Doing this / Review / Files — never a
                   leftover Integrations bucket. */
                /* M700 (Strip bay). The bay groups by STATE — Needs you,
                   Working, Idle, Failing, then the sessionless objects — and
                   each row reports its own group. A lit task lens no longer
                   regroups the list by role (M270): a strip outside the task
                   steps back instead, so what waits on you stays at the top
                   whichever task is lit. */
                void bayVersion
                const lens = props.taskMemberReason
                const grouped = bayGroups(props.rows)
                return grouped.flatMap((group) => [
                  <li key={`h:${group.id}`} className="rail-heading" data-rail-group={group.id}><button type="button" className="rail-heading__button" aria-expanded={!collapsed.has(group.id)} {...shellControl(() => toggleGroup(group.id))}>{collapsed.has(group.id) ? <ChevronRight /> : <ChevronDown />}<span>{group.label} {group.rows.length}</span></button></li>,
                  ...group.rows.map((row) => (
                    <RailPanelRow
                      key={row.id}
                      row={row}
                      selected={row.id === props.selectedId}
                      onGoTo={props.onGoToPanel}
                      onStart={props.onStartPanel}
                      merged={props.merged}
                      onClose={props.onClosePanel}
                      groupId={group.id}
                      hidden={collapsed.has(group.id)}
                      outside={lens !== undefined && lens(row.id) === undefined}
                      ask={askOf.get(row.id)}
                      onAnswer={props.onAnswer}
                      {...(row.id === props.selectedId ? { folder: props.selectedFolder, onPause: pauseAgent, onHandOff: props.onHandOffPanel, onRestart: props.onRestartPanel } : {})}
                    />
                  ))
                ])
              })()}
            </ul>
            </>
          )}
        </>
      )}
    </aside>
  )
}

export const Navigator = memo(NavigatorImpl)

/** M93. A relative time for a snapshot row; the exact time is the title. */
const ago = (at: number): string => agoWords(Date.now() - at)
