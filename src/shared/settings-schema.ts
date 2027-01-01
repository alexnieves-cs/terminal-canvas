/**
 * Every user-facing toggle in the app, as data.
 *
 * This module imports NOTHING — not electron, not node, not a sibling. That is
 * deliberate and load-bearing: it is what keeps verify:layout in the cheap
 * plain-node tier while covering the schema, and it is what lets main and the
 * renderer both read the same declarations without either owning them.
 *
 * Adding a setting means adding an entry here and nothing else. The palette
 * builds its rows from this list, main/menu.ts builds the Restore submenu from
 * it, and layout-store.ts resolves defaults from it — so a setting that exists
 * here exists everywhere, and one that does not exist here cannot be set.
 */

export type SettingValue = boolean | string | number | string[]

/**
 * Named once so the menu's submenu label, the menu's `settingsInCategory`
 * query, and every SettingDef's own `category` field can't drift from one
 * another by a typo — a mismatch here returns [] and renders as a silently
 * empty submenu, with nothing in any log. See CLAUDE.md.
 */
export const RESTORE_CATEGORY = 'Restore on launch'

/** Named once, for the same anti-typo reason RESTORE_CATEGORY is. */
export const AGENT_CATEGORY = 'Agent state'

/** Named once, for the same anti-typo reason RESTORE_CATEGORY is. */
export const SHELL_CATEGORY = 'Shell'

/** Named once, for the same anti-typo reason RESTORE_CATEGORY is. */
export const FILES_CATEGORY = 'Files'

/** Named once, for the same anti-typo reason RESTORE_CATEGORY is. */
export const SESSION_CATEGORY = 'Sessions'
export const ACCESSIBILITY_CATEGORY = 'Accessibility'
/** Named once, for the same anti-typo reason RESTORE_CATEGORY is. */
export const APPEARANCE_CATEGORY = 'Appearance'
/**
 * M48. Not a user-facing category: the hint strip's memory lives in the same
 * map every other persisted fact does (one map, never a bespoke home), but
 * nobody chooses it from a menu.
 */
export const HINTS_CATEGORY = 'Hints'
/** Named once, for the same anti-typo reason RESTORE_CATEGORY is. */
export const TERMINAL_CATEGORY = 'Terminal'

/** M112. Named once, for the same anti-typo reason RESTORE_CATEGORY is. */
export const TELEMETRY_CATEGORY = 'Privacy & telemetry'
/** M123. Named once, for the same anti-typo reason RESTORE_CATEGORY is. */
export const UPDATES_CATEGORY = 'Updates'
/**
 * M446. Named once, for the same anti-typo reason RESTORE_CATEGORY is.
 * A list produces no palette row, so this category does not become a second
 * settings surface beside the Keyboard page.
 */
export const KEYBOARD_CATEGORY = 'Keyboard'
/**
 * M1281. What only the One zoom window obeys. Its own sheet shows these (one/settings/); the current app's
 * Settings and palette leave them out, because there they would be rows that change nothing.
 */
export const ONE_ZOOM_CATEGORY = 'Your rooms'
/**
 * M496. Named once, for the same anti-typo reason RESTORE_CATEGORY is. The
 * surfaces the cut list hid: each `labs.*` id is a LabDef's `setting` in
 * shared/labs.ts, which `verify:palette labs.1` pins both ways.
 */
export const LABS_CATEGORY = 'Labs'

export interface SettingDef {
  /** Dotted and stable — it is the persisted key, so renaming one loses the
   *  user's choice with no migration. Prefix by area: `restore.`, `agent.`. */
  id: string
  label: string
  /** One line, shown under the label. Says what the setting DOES, not what it is. */
  description: string
  /**
   * Synonyms the fuzzy matcher should see but the row should not show. The
   * whole argument for a searchable settings surface (ideas-backlog #11) is
   * that a user looking for the theme types "dark" — so a setting findable
   * only by its own label is a setting most users will not find.
   */
  keywords: string[]
  /**
   * `boolean` and `number` track what `typeof` can answer; `enum` is a
   * string drawn from `values`, and both parsers reject one outside that
   * list exactly as they reject an out-of-range number. An earlier 'enum'
   * member with no enum-typed setting behind it was removed as a
   * customer-free abstraction (M23-spec §9.1); `appearance.theme` is its
   * customer, and it is the FIRST enum, so anything that renders a setting
   * (the palette's row builder, the menu) has to handle the type or the
   * setting silently gets no row.
   */
  type: 'boolean' | 'number' | 'enum' | 'list' | 'text'
  default: SettingValue
  /** The legal values of an `enum` setting, in the order the palette cycles them. */
  values?: readonly string[]
  /**
   * M404. What the palette row SAYS for a value, where the stored value is a
   * code word the product no longer uses (`shell.navigator`'s `vault` is the
   * Notes pane). Display only: the value written, parsed and persisted stays
   * the key, so no saved file changes. Absent = the value is its own label.
   */
  valueLabels?: Readonly<Record<string, string>>
  /** Groups rows in the palette and names the menu submenu they came from. */
  category: string
  /**
   * Inclusive bounds for a `number` setting; ignored for booleans.
   *
   * They exist because both ends of the idleness threshold fail SILENTLY: at
   * 0 every pause between tokens reads as "finished" and the border strobes,
   * and at an hour the signal lands long after you have looked. The app keeps
   * working in both cases, which is exactly why the store refuses the value
   * rather than trusting whoever typed it.
   */
  min?: number
  max?: number
  /**
   * M96. Present means a PLAN may write this key (`set-setting`). A closed
   * list, and short on purpose: cosmetic and attention keys only. Never a
   * ceiling (`agents.*` — a plan that can raise its own has none), never a
   * path (`vault.root` reads disk), never what survives quit. Absent refuses
   * by name in `shared/plan.ts`.
   */
  planWritable?: true
}

/**
 * M6b ships with exactly the three settings that already existed as
 * RestoreSettings. That is not a placeholder: ideas-backlog #11 warns against
 * building this schema before three or four toggles exist, and migrating the
 * three real ones is what stops it being an abstraction with no customers.
 * M6c and M6d add theirs.
 */
export const SETTINGS: readonly SettingDef[] = [
  {
    id: 'restore.layout',
    label: 'Restore panel layout',
    description: 'reopen the panels you had open when the app last quit',
    keywords: ['panels', 'layout', 'reopen', 'session', 'startup', 'launch'],
    type: 'boolean',
    default: true,
    category: RESTORE_CATEGORY
  },
  {
    id: 'restore.camera',
    label: 'Restore camera position',
    description: 'return the canvas to the pan and zoom you left it at',
    keywords: ['camera', 'zoom', 'pan', 'viewport', 'position', 'startup'],
    type: 'boolean',
    default: true,
    category: RESTORE_CATEGORY
  },
  {
    id: 'restore.focus',
    label: 'Restore selection & focus',
    description: 'reselect the panel that was selected when the app last quit',
    keywords: ['focus', 'selection', 'selected', 'highlight', 'startup'],
    type: 'boolean',
    default: true,
    category: RESTORE_CATEGORY
  },
  {
    // M247. The agent → object links. planWritable, so `set-setting` and the
    // `agent-links` verb both reach it from a plan.
    id: 'canvas.agentLinks',
    planWritable: true,
    label: 'Show agent links',
    description: 'draw a line from each agent to the files, notes and checklists it read, wrote or drafted',
    keywords: ['links', 'edges', 'agent', 'files', 'touched', 'read', 'wrote', 'draft', 'lines'],
    type: 'boolean',
    default: true,
    category: AGENT_CATEGORY
  },
  {
    id: 'agent.glow',
    planWritable: true,
    label: 'Show agent state on panels',
    description: 'colour a panel’s border by what its agent is doing',
    keywords: ['glow', 'border', 'colour', 'color', 'status', 'busy', 'idle', 'state', 'highlight'],
    type: 'boolean',
    default: true,
    category: AGENT_CATEGORY
  },
  {
    // M82. Two ceilings the canvas enforces. 0 is no ceiling for both, which
    // is every canvas that has never opened this page.
    id: 'agents.maxConcurrent',
    label: 'Agents working at once',
    description: 'how many agents may work at once; a send past this queues with its reason; 0 is no ceiling',
    keywords: ['concurrency', 'limit', 'ceiling', 'parallel', 'queue', 'at once', 'budget'],
    type: 'number',
    default: 0,
    min: 0,
    max: 32,
    category: AGENT_CATEGORY
  },
  {
    // M571 (lane O). Off by default: drafting a rule from lessons, and (M573)
    // replaying a task to prove it, each run an agent and spend money. Not
    // planWritable: an agent never turns on a door that runs agents.
    id: 'learn.agents',
    label: 'Lessons: let an agent draft and prove rules',
    description: 'on the Lessons page, a press can ask an agent (with no tools) to draft a CLAUDE.md line or a skill from related lessons, and another can prove a draft by replaying the task in a scratch copy, where an agent can read and edit files but run no command; each press is one paid run, and nothing is written to your repository until you accept it',
    keywords: ['lessons', 'learn', 'rules', 'claude.md', 'skill', 'propose', 'draft', 'harness'],
    type: 'boolean',
    default: false,
    category: AGENT_CATEGORY
  },
  {
    id: 'agents.budgetUsd',
    label: 'Budget for this canvas',
    description: 'stop this canvas\'s agents when their reported cost reaches this many dollars; a send past this is refused by name; 0 is no ceiling',
    keywords: ['budget', 'cost', 'dollars', 'spend', 'ceiling', 'limit', 'money'],
    type: 'number',
    default: 0,
    min: 0,
    max: 1000,
    category: AGENT_CATEGORY
  },
  {
    // M553 (lane J). Off unless a person turns it on, and never
    // `planWritable`: a plan that could set this would be an agent choosing to
    // run itself with prompts off. On, Tonight and auto mode OFFER a
    // sandboxed run per task; nothing becomes sandboxed by this switch alone.
    id: 'vm.lanes',
    label: 'Sandboxed lanes',
    description: 'let Tonight and auto mode run a task in a throwaway Linux VM with prompts off; only its folder is shared, and the network is an allowlist',
    keywords: ['sandbox', 'sandboxed', 'vm', 'virtual machine', 'container', 'docker', 'orbstack', 'yolo', 'prompts off', 'isolation'],
    type: 'boolean',
    default: false,
    category: AGENT_CATEGORY
  },
  {
    id: 'vm.cpus',
    label: 'Sandboxed lane CPUs',
    description: 'how many CPU cores one sandboxed lane\'s VM may use',
    keywords: ['sandbox', 'vm', 'cpu', 'cores', 'cap'],
    type: 'number',
    default: 4,
    min: 1,
    max: 64,
    category: AGENT_CATEGORY
  },
  {
    id: 'vm.memoryMiB',
    label: 'Sandboxed lane memory (MiB)',
    description: 'how much memory one sandboxed lane\'s VM may use, in MiB',
    keywords: ['sandbox', 'vm', 'memory', 'ram', 'cap'],
    type: 'number',
    default: 4096,
    min: 256,
    max: 262144,
    category: AGENT_CATEGORY
  },
  {
    id: 'vm.image',
    label: 'Sandboxed lane image',
    description: 'the image a sandboxed lane boots; build it from docs/streams/vm-lane/ (it carries claude and the network lock)',
    keywords: ['sandbox', 'vm', 'image', 'container', 'docker'],
    type: 'text',
    default: 'terminal-canvas/lane:1',
    category: AGENT_CATEGORY
  },
  {
    // M847 (AG4). The custom ACP row's command. Words split on whitespace, no
    // quoting, never through a shell (backend-adapters.ts splitAcpCommand).
    // Not planWritable: a plan must not choose which program the app starts.
    id: 'agents.acpCommand',
    label: 'Custom ACP agent command',
    description: 'the command for a chat with any agent that speaks the Agent Client Protocol, such as my-agent --acp; split on spaces with no quoting; offered only with Show more agents in chat (preview) on, in Labs',
    keywords: ['acp', 'agent client protocol', 'custom', 'agent', 'command', 'chat', 'gemini', 'opencode'],
    type: 'text',
    default: '',
    category: AGENT_CATEGORY
  },
  {
    // Comma-separated, beyond the model's own hosts, which are always allowed.
    id: 'vm.allowHosts',
    label: 'Sandboxed lane network allowlist',
    description: 'hosts a sandboxed lane may reach besides Claude\'s own, comma-separated (a leading *. allows subdomains), such as registry.npmjs.org; every host here is a way out for what the agent reads, so avoid wide wildcards like *.amazonaws.com',
    keywords: ['sandbox', 'vm', 'network', 'allowlist', 'egress', 'hosts', 'proxy', 'firewall'],
    type: 'text',
    default: '',
    category: AGENT_CATEGORY
  },
  {
    // Subscriber arm of the same stop path as budgetUsd: utilization comes
    // from rate_limit_event (max of the 5-hour and weekly windows).
    id: 'agents.budgetWindowPercent',
    label: 'Stop at this % of the usage window',
    description: 'stop this canvas\'s agents when the binding Claude usage window (5-hour or weekly, whichever is higher) reaches this percent, for subscribers; 0 is no ceiling',
    keywords: ['budget', 'window', 'percent', 'rate', 'limit', 'subscriber', 'five hour', 'weekly', 'ceiling'],
    type: 'number',
    default: 0,
    min: 0,
    max: 100,
    category: AGENT_CATEGORY
  },
  {
    // M350. Each agent's OWN caps, beside the canvas's (M82): a canvas under
    // budget can still hold one agent that has spent or filled its share. Main
    // enforces both, outside the agent loop; 0 is no cap.
    id: 'agents.nodeCapUsd',
    label: 'Spend cap for each agent',
    description: 'hold an agent when its own reported cost reaches this many dollars, across every process it has run; a send to it is refused by name until raised; 0 is no cap',
    keywords: ['cap', 'spend', 'cost', 'dollars', 'budget', 'per agent', 'node', 'limit', 'ceiling', 'hold'],
    type: 'number',
    default: 0,
    min: 0,
    max: 1000,
    category: AGENT_CATEGORY
  },
  {
    id: 'agents.nodeCapContextK',
    label: 'Context cap for each agent (thousands of tokens)',
    description: 'stop an agent\'s turn when its conversation reaches this many thousand tokens, and hold it until raised; it is measured on every message, so the turn that crosses it is the one stopped; 0 is no cap',
    keywords: ['cap', 'context', 'tokens', 'window', 'per agent', 'node', 'limit', 'ceiling', 'hold', 'compact'],
    type: 'number',
    default: 0,
    min: 0,
    max: 2000,
    category: AGENT_CATEGORY
  },
  {
    // M376. Arc 2's team queue: off by default, because a teammate allowing a
    // command runs it on THIS machine — sharing a canvas is not consent to it.
    id: 'agents.teamAsks',
    label: 'Ask the team to approve on a shared canvas',
    description: 'on a shared canvas, send each of your agents\' permission requests to the team as well: anyone who may edit the canvas can allow it once or deny it, and you can still answer here; plans and credential writes stay yours alone',
    keywords: ['team', 'approve', 'approval', 'permission', 'queue', 'shared', 'teammate', 'ask', 'allow', 'deny'],
    type: 'boolean',
    default: false,
    category: AGENT_CATEGORY
  },
  {
    id: 'agents.teamEscalateUsd',
    label: 'Two approvers past this spend',
    description: 'once an agent\'s own reported cost reaches this many dollars, a request sent to the team needs two different people to allow it, and your answer here is one of them; 0 is always one',
    keywords: ['team', 'approve', 'approval', 'escalate', 'two', 'second', 'spend', 'threshold', 'dollars', 'cost'],
    type: 'number',
    default: 0,
    min: 0,
    max: 1000,
    category: AGENT_CATEGORY
  },
  {
    // M556 (lane K). Off by default: a snapshot writes objects and a hidden
    // ref into the person's own repository, which is a write outside the app.
    id: 'agents.turnSnapshots',
    label: 'Snapshot each agent turn',
    description: 'when an agent in a git repository finishes a turn, keep its files as a hidden snapshot (never a branch, never your index or stash), so Replay can branch a new worktree and conversation from that turn; the newest 50 per agent are kept, and closing the agent removes them',
    keywords: ['fork', 'branch', 'turn', 'snapshot', 'replay', 'worktree', 'rewind', 'checkpoint', 'history'],
    type: 'boolean',
    default: false,
    category: AGENT_CATEGORY
  },
  {
    id: 'agent.bell',
    planWritable: true,
    label: 'Detect the terminal bell',
    description: 'treat a bell, or a terminal notification (OSC 9, 99 or 777), as “this panel wants you”; your CLI must be set to send one; Claude Code’s notification channel defaults to auto',
    keywords: ['bell', 'alert', 'notify', 'notification', 'attention', 'ping', 'sound', 'osc'],
    type: 'boolean',
    default: true,
    category: AGENT_CATEGORY
  },
  {
    id: 'attention.notify',
    planWritable: true,
    label: 'Notify me when a panel needs me',
    description: 'post an OS notification when a panel wants you and this window is behind another; clicking it flies here to that panel',
    keywords: ['notify', 'notification', 'os', 'alert', 'attention', 'background', 'dock', 'badge'],
    type: 'boolean',
    default: true,
    category: AGENT_CATEGORY
  },
  {
    id: 'attention.sound',
    planWritable: true,
    label: 'Play a sound when a panel needs me',
    description: 'ring the system alert sound when a panel wants you; it is off by default and uses your own alert sound and volume, and works when this window is hidden',
    keywords: ['sound', 'beep', 'alert', 'audio', 'attention', 'ping', 'chime'],
    type: 'boolean',
    default: false,
    category: AGENT_CATEGORY
  },
  {
    id: 'accessibility.screenReaderMode',
    label: 'Screen reader mode',
    description: 'let a screen reader read each live terminal by keeping a text mirror of its buffer; it is off by default, because the mirror is costly, and a carded or off-screen panel has none to read',
    keywords: ['screen', 'reader', 'accessibility', 'a11y', 'voiceover', 'aria', 'blind', 'sr'],
    type: 'boolean',
    default: false,
    category: ACCESSIBILITY_CATEGORY
  },
  {
    id: 'accessibility.highContrast',
    label: 'High contrast',
    description: 'stronger borders and less translucency, independent of light or dark; it is off by default',
    keywords: ['contrast', 'accessibility', 'a11y', 'wcag', 'borders', 'translucency', 'glass'],
    type: 'boolean',
    default: false,
    category: ACCESSIBILITY_CATEGORY
  },
  {
    id: 'appearance.theme',
    planWritable: true,
    label: 'Theme',
    description: 'follow the system appearance, or force light or dark; the terminal follows the theme too',
    // "dark" and "light" are what a user types looking for this; the label
    // says neither.
    keywords: ['theme', 'dark', 'light', 'appearance', 'mode', 'system', 'colour', 'color'],
    type: 'enum',
    values: ['system', 'light', 'dark'],
    default: 'system',
    category: APPEARANCE_CATEGORY
  },
  {
    id: 'appearance.startupAnimation',
    label: 'Startup animation',
    description: 'play field lines on a first launch or after an update, and trace your saved layout on every other launch; reduced motion always skips it',
    keywords: ['splash', 'startup', 'launch', 'animation', 'motion', 'intro'],
    type: 'boolean',
    default: true,
    category: APPEARANCE_CATEGORY
  },
  {
    id: 'agent.idleAfterMs',
    label: 'Idle after',
    description: 'call a working panel idle after this many milliseconds of silence',
    keywords: ['idle', 'timeout', 'threshold', 'delay', 'quiet', 'silence', 'milliseconds'],
    type: 'number',
    // PROVISIONAL, half measured. The within-turn half was measured on
    // 2026-12-09 (`npm run handcheck` 18, claude 2.1.340 on haiku, three short
    // tasks): across 231 gaps in claude's headless stream, p50 21 ms, p99
    // 835 ms, max 1226 ms. A terminal shows the TUI, whose spinner prints
    // between those, so a panel's own gaps are shorter still: 1500 sits above
    // every within-turn gap seen, which is the half that stops a thinking
    // agent from flickering idle. The other half, the shortest turn boundary
    // worth noticing, is a judgement nobody has made; and the weekly handcheck
    // workflow re-measures the first half on a Mac against the newest CLI.
    default: 1500,
    min: 250,
    max: 60000,
    category: AGENT_CATEGORY
  },
  {
    id: 'agent.edgeIndicators',
    planWritable: true,
    label: 'Point at off-screen panels that want you',
    description: 'draw an arrow on the edge of the canvas for each panel that wants you but is out of view',
    keywords: ['edge', 'arrow', 'pip', 'indicator', 'offscreen', 'off-screen', 'attention', 'pointer', 'wants'],
    type: 'boolean',
    default: true,
    category: AGENT_CATEGORY
  },
  {
    id: 'canvas.minimap',
    planWritable: true,
    label: 'Show the overview',
    description: 'draw every panel as a block in its state colour in the top corner of the canvas, with the camera as a rectangle; click or drag it to move',
    keywords: ['minimap', 'overview', 'map', 'thumbnail', 'status board', 'blocks'],
    type: 'boolean',
    default: true,
    category: SHELL_CATEGORY
  },
  {
    id: 'shell.railOpen',
    label: 'Show the side rail',
    description: 'keep the left rail open beside the canvas',
    keywords: ['rail', 'sidebar', 'side bar', 'left', 'panel list', 'outline', 'shell', 'chrome', 'hide'],
    type: 'boolean',
    default: true,
    category: SHELL_CATEGORY
  },
  {
    id: 'shell.inspectorOpen',
    label: 'Show the inspector',
    description: 'keep the right inspector open beside the canvas',
    keywords: ['inspector', 'details', 'properties', 'right', 'sidebar', 'info', 'shell', 'chrome', 'hide'],
    type: 'boolean',
    default: true,
    category: SHELL_CATEGORY
  },
  {
    // The wide window and the narrower one each REMEMBER their own panel
    // arrangement. `shell.railOpen`/`shell.inspectorOpen` above stay the
    // arrangement in force; these two are where useShellChrome parks it when
    // the window crosses into the other class, and what it restores from on
    // the way back. `unset` = this class has never been left: inherit.
    id: 'shell.layout.wide',
    label: 'Wide-window panel arrangement',
    description: 'which side panes the wide window had open when it last narrowed, restored when it is wide again',
    keywords: ['layout', 'arrangement', 'wide', 'window', 'rail', 'inspector', 'remember', 'shell'],
    type: 'enum',
    values: ['unset', 'none', 'rail', 'inspector', 'both'],
    default: 'unset',
    category: SHELL_CATEGORY
  },
  {
    id: 'shell.layout.narrow',
    label: 'Narrow-window panel arrangement',
    description: 'which side panes a narrower window had open when it last widened, restored when it narrows again',
    keywords: ['layout', 'arrangement', 'narrow', 'compact', 'small', 'window', 'rail', 'inspector', 'remember', 'shell'],
    type: 'enum',
    values: ['unset', 'none', 'rail', 'inspector', 'both'],
    default: 'unset',
    category: SHELL_CATEGORY
  },
  {
    id: 'shell.navigator',
    label: 'Navigator pane',
    description: 'show Panels, Workspaces, Notes, Connections, Teammates, Board or Skills in the navigator; the Files pane is its own toggle (⌘B)',
    keywords: ['navigator', 'rail', 'sidebar', 'panels', 'workspaces', 'dock', 'pane', 'shell', 'board', 'skills'],
    type: 'enum',
    values: ['panels', 'workspaces', 'vault', 'integrations', 'teammates', 'board', 'skills'],
    valueLabels: { panels: 'Panels', workspaces: 'Workspaces', vault: 'Notes', integrations: 'Connections', teammates: 'Teammates', board: 'Board', skills: 'Skills' },
    default: 'panels',
    category: SHELL_CATEGORY
  },
  {
    // M268. The center column's page. The canvas stays mounted when another
    // page is showing — this enum only chooses which sibling is visible.
    // Sessions and Review persist (R-010). Focus and People stay in memory:
    // layout-store drops a value that is not in this list. Auto-collapsing
    // the rail/inspector is a VIEW rule in useShellChrome, not a write to
    // shell.railOpen / shell.inspectorOpen.
    id: 'shell.centerView',
    label: 'Center view',
    description: 'show Decisions, the canvas, Sessions, Review, or the Orchestration overview in the center column',
    keywords: ['orchestration', 'orchestrate', 'dashboard', 'overview', 'ops', 'agents', 'center', 'view', 'canvas', 'decisions', 'home', 'shell', 'sessions', 'review'],
    type: 'enum',
    values: ['canvas', 'decisions', 'orchestration', 'sessions', 'review'],
    default: 'canvas',
    category: SHELL_CATEGORY
  },
  {
    // (this redesign) The inspector's width, dragged from its own left edge; a `number`
    // setting like `terminal.fontSize` rather than a bespoke store, so the
    // one persisted-settings home covers it too. Bounds: 220 is the
    // narrowest the action bar's primary button and ⋯ menu stay usable at,
    // 480 is wide enough that the canvas underneath would otherwise
    // disappear on a small window.
    id: 'shell.inspectorWidth',
    label: 'Inspector width',
    description: 'how wide the right inspector opens; drag its left edge, or set a number here',
    keywords: ['inspector', 'width', 'resize', 'wide', 'panel', 'sidebar', 'shell'],
    type: 'number',
    default: 260,
    min: 220,
    max: 480,
    category: SHELL_CATEGORY
  },
  {
    // M279. The navigator's width, dragged from its own right edge — the
    // inspector's rule mirrored. 300 is the floor `verify:styles rail-w.1`
    // pins for the column (a narrower rail truncates every row's tail); 480
    // is the inspector's own ceiling, for the same reason it has one.
    id: 'shell.navWidth',
    label: 'Navigator width',
    description: 'how wide the left navigator opens; drag its right edge, or set a number here',
    keywords: ['navigator', 'rail', 'width', 'resize', 'wide', 'sidebar', 'shell'],
    type: 'number',
    default: 300,
    min: 300,
    max: 480,
    category: SHELL_CATEGORY
  },
  {
    // (this redesign) "Pin" the inspector open through the auto-collapse the Compact
    // breakpoint already applies to both side panes (`.shell[data-bp="compact"]`
    // zeroes `--shell-ctx-w`) — the meaning `Let users … pin the inspector`
    // (#17) has in an app that already narrows the window automatically.
    // `shell.inspectorOpen` is a separate, coarser on/off; this only overrides
    // the compact-width auto-collapse for a user who wants it open anyway.
    id: 'shell.inspectorPinned',
    label: 'Keep the inspector open when the window narrows',
    description: 'override the automatic collapse at a narrow window width, so the inspector stays open',
    keywords: ['inspector', 'pin', 'pinned', 'compact', 'narrow', 'collapse', 'sidebar', 'shell'],
    type: 'boolean',
    default: false,
    category: SHELL_CATEGORY
  },
  {
    id: 'shell.contextTab',
    label: 'Context tab',
    description: 'open the context pane on Detail (what this panel is), Work (what it did and cost), Tools (what it can do), or Activity (what it has done, newest first)',
    keywords: ['context', 'inspector', 'tab', 'detail', 'work', 'tools', 'activity', 'shell'],
    type: 'enum',
    values: ['detail', 'work', 'tools', 'activity'],
    default: 'detail',
    category: SHELL_CATEGORY
  },
  {
    id: 'shell.collapsedRailGroups',
    label: 'Collapsed navigator sections',
    description: 'remember which Canvas navigator sections you folded closed',
    keywords: ['navigator', 'sections', 'groups', 'collapse', 'fold'],
    type: 'list',
    default: [],
    category: SHELL_CATEGORY
  },
  {
    id: 'terminal.fontSize',
    planWritable: true,
    label: 'Terminal font size',
    // M49. A font size change is a RESIZE wearing a hat: bigger cells mean
    // fewer columns, which is a pty:resize, which is a SIGWINCH, which is a
    // full-screen agent TUI repainting its frame. Committed per press, never
    // live. The bounds are legibility on one end and a 24px grid that fits
    // nothing on the other.
    description: 'size terminal text, in pixels; a panel can override it from the palette',
    keywords: ['font', 'size', 'text', 'terminal', 'bigger', 'smaller', 'zoom', 'type', 'typography'],
    type: 'number',
    default: 13,
    min: 9,
    max: 24,
    category: TERMINAL_CATEGORY
  },
  {
    id: 'hints.seen',
    label: 'Gesture hints seen',
    description: 'remember which first-run gesture hints have been used once and faded',
    keywords: ['hints'],
    // M48. A LIST — the second customer of a non-boolean type after M45's
    // enum. The palette mints no row for a list; hints are not a setting a
    // person toggles, and a row that said "Gesture hints seen: pan, zoom"
    // would be noise on the one surface that has to stay scannable.
    type: 'list',
    default: [],
    category: HINTS_CATEGORY
  },
  {
    id: 'placement.snap',
    planWritable: true,
    label: 'Snap panels while dragging',
    description: 'snap a dragged panel’s edges and centre to nearby panels, with a guide line; off, you align by eye',
    keywords: ['snap', 'snapping', 'align', 'guides', 'grid', 'placement', 'drag'],
    type: 'boolean',
    default: true,
    category: SHELL_CATEGORY
  },
  {
    id: 'files.treeOpen',
    label: 'Show the file tree',
    // Says what it DOES, not what it is. M46: the tree is the navigator's
    // Files pane, so ON shows it in place of the panels/workspaces list.
    description: 'show the file tree in the navigator pane, in place of the panel list',
    // A user who wants this has no vocabulary for "tree". They will type
    // "files", "explorer", "sidebar" or "browser" — so a setting findable only
    // by its own label is a setting most users will not find. The rail's own
    // keywords make the same argument for "sidebar".
    keywords: ['files', 'file tree', 'tree', 'explorer', 'browser', 'directory',
      'folder', 'sidebar', 'shell', 'chrome', 'hide'],
    type: 'boolean',
    // CLOSED by default, unlike the rail and inspector. It is a fourth thing
    // competing for horizontal width — at 220 + 240 + 260 a 1280px window has
    // 560px of canvas left — so the user opens it when they want it.
    default: false,
    category: FILES_CATEGORY
  },
  {
    // M85. The vault's folder. A `text` setting rather than a bespoke store:
    // this schema is the one home for anything a user sets, and a second home
    // for one path would be a second thing to persist, migrate and forget.
    // Empty by DEFAULT and empty is a real value — the pane says so and
    // offers the verb that fixes it, rather than hiding itself.
    id: 'vault.root',
    label: 'Notes folder',
    description: 'the folder of markdown notes the Notes pane lists and links between',
    keywords: ['vault', 'notes', 'markdown', 'wiki', 'zettel', 'backlinks', 'obsidian'],
    type: 'text',
    default: '',
    category: FILES_CATEGORY
  },
  {
    // M313. Where "Open in editor" goes. `auto` takes the first editor CLI on
    // the login PATH (editor-open.ts's order), then an installed editor's URL
    // scheme, then the file's default app — and says which it used.
    id: 'files.editor',
    label: 'Open files in',
    description: 'the editor that “Open in editor” uses for a file at a line, or a whole worktree',
    keywords: ['editor', 'vscode', 'code', 'cursor', 'zed', 'sublime', 'idea', 'jetbrains', 'open', 'line', 'ide'],
    type: 'enum',
    default: 'auto',
    values: ['auto', 'vscode', 'cursor', 'windsurf', 'zed', 'sublime', 'idea', 'webstorm', 'system'],
    category: FILES_CATEGORY
  },
  {
    id: 'files.showHidden',
    planWritable: true,
    label: 'Show hidden files',
    description: 'list dotfiles and dot-directories in the file tree',
    keywords: ['hidden', 'dotfiles', 'dot files', 'invisible', 'git', 'files', 'tree'],
    type: 'boolean',
    // Off, because `.git` at a repository root is pure noise in a navigator.
    // A SettingDef rather than a hardcode: this repo's standing rule is that
    // anything a user can toggle lives in this one schema.
    default: false,
    category: FILES_CATEGORY
  },
  {
    id: 'session.keepOnQuit',
    label: 'Keep agents running after quit',
    // Says what it DOES and what it NEEDS. The direct backend has no sessions
    // to keep, and a toggle that is silently ignored is worse than one that
    // names its precondition.
    description: 'keep every panel’s process running after you quit, and reattach on the next launch; needs tmux, and without it processes end with the app either way',
    keywords: ['quit', 'keep', 'running', 'survive', 'outlive', 'detach', 'reattach', 'tmux', 'background', 'agents', 'exit'],
    type: 'boolean',
    // OFF by default, and decided rather than defaulted into (M38's spec): a
    // person who quits an app expects its processes to stop, and an agent
    // left burning tokens behind a quit is the surprise this description
    // has to name. The author who wants the opposite is one palette row away.
    default: false,
    category: SESSION_CATEGORY
  },
  {
    id: 'scrollback.persist',
    label: 'Keep recent output on disk',
    // The cap and the caveat, both: the cap is what bounds the disk, and the
    // caveat is backlog #31's rule stated where the switch is — agents print
    // secrets, and this is the honest reason a user would turn it off.
    description: 'keep each panel’s recent output on disk (up to 2 MB per panel) so a restored panel can show it and search can find it; agents print secrets, so turn this off if that worries you',
    keywords: ['scrollback', 'history', 'log', 'output', 'persist', 'disk', 'search', 'secrets', 'restore'],
    type: 'boolean',
    // ON by default: a restored canvas whose every panel shows nothing is the
    // failure M39 exists to end, and the description says the cost plainly.
    default: true,
    category: SESSION_CATEGORY
  },
  {
    // M112. Nothing leaves the machine until a DSN is here, and NOT
    // planWritable: a plan that could switch telemetry on has the shape of
    // one that raises its own ceiling. Read once at launch (main/index.ts),
    // which the description says.
    id: 'telemetry.sentryDsn',
    label: 'Sentry DSN',
    description: 'send crash reports and errors to a Sentry project you own; nothing is sent until a DSN is here; takes effect on next launch',
    keywords: ['sentry', 'telemetry', 'crash', 'errors', 'reporting', 'privacy', 'dsn'],
    type: 'text',
    default: '',
    category: TELEMETRY_CATEGORY
  },
  {
    // M652. The maintainers' half of crash reporting, and OFF: a person opts
    // in, nothing opts them in. Never planWritable, for telemetry.sentryDsn's
    // reason. The description says what is sent, what is removed, and — while
    // main/telemetry.ts's PROJECT_DSN is empty — that nothing is sent at all;
    // `verify:file telemetry.6` fails if that clause and the constant disagree.
    id: 'telemetry.crashReports',
    label: 'Send crash reports to the maintainers',
    description: 'when the app hits an error, send the error’s name, its message and where in the code it happened; tokens and paths under your home folder are removed first, and terminal output, file contents and prompts are never included; your own Sentry DSN above takes its place when set; takes effect on next launch; this build has no reporting address yet, so nothing is sent',
    keywords: ['crash', 'report', 'telemetry', 'errors', 'privacy', 'maintainers', 'opt in', 'sentry'],
    type: 'boolean',
    default: false,
    category: TELEMETRY_CATEGORY
  },
  {
    // M701. A log for the person, on their own machine: when agents needed
    // them, when they answered, when the app lost focus, which panel kinds
    // were open (shared/event-log.ts holds the record format, and every field
    // a record can carry). OFF by default and never planWritable, for
    // telemetry.crashReports' reason. Read at every record, so it takes
    // effect at once. The description names what is written and what never
    // is, and `verify:event-log setting.1` holds it to that.
    id: 'telemetry.localEventLog',
    label: 'Keep a usage log on this Mac',
    description: 'write a private log of when agents need you, when you answer, when the app loses or regains focus and which panel kinds are open, so you can measure how you work; it never leaves this Mac, unless you tick the box that adds a summary of its counts to a feedback draft you then read and submit yourself; commands, output, prompts, paths and titles are never written; files are kept 30 days in the app’s data folder under event-log',
    keywords: ['usage', 'log', 'event', 'measure', 'metrics', 'focus', 'attention', 'local', 'privacy', 'opt in'],
    type: 'boolean',
    default: false,
    category: TELEMETRY_CATEGORY
  },
  {
    // M488. Off unless a person turns it on, and never `planWritable`: a plan
    // that could set this would be an agent granting itself the answer to its
    // own permission prompts. The description names who it reaches HONESTLY:
    // the control socket is any process this user runs, and an agent in a
    // panel that skips `tc` is one (the token refusal only stops an accident).
    id: 'remote.mcpWrites',
    label: 'Let MCP clients answer approvals and accept work',
    description: 'allow or deny a chat\'s permission request and merge a task\'s lane through tc mcp; while it is on, any program you run on this Mac can do this, including an agent in a panel that talks to the control socket directly; each answer goes on the decision record',
    keywords: ['mcp', 'remote', 'approve', 'approval', 'permission', 'accept', 'merge', 'claude code', 'client', 'write'],
    type: 'boolean',
    default: false,
    category: TELEMETRY_CATEGORY
  },
  {
    // M489. Off while empty. A topic is readable by anyone who knows its name,
    // so the description says to make it unguessable, and the push carries
    // only a panel's name and its question — scrubbed, paths cut to a basename
    // (main/phone-alerts.ts). Not planWritable: an agent never chooses where
    // this app sends words.
    id: 'remote.ntfyTopic',
    label: 'Phone alerts: ntfy topic',
    description: 'when an agent is waiting on you and you are away from your Mac, push its name and question to this ntfy topic; subscribe to the same topic in the ntfy app; anyone who knows the name can read it, so make it long and random; empty is off',
    keywords: ['phone', 'ntfy', 'push', 'alert', 'notification', 'mobile', 'away', 'remote', 'topic'],
    type: 'text',
    default: '',
    category: TELEMETRY_CATEGORY
  },
  {
    id: 'remote.ntfyServer',
    label: 'Phone alerts: ntfy server',
    description: 'the ntfy server to push through: the free public one, or your own; https only',
    keywords: ['phone', 'ntfy', 'server', 'self-hosted', 'push', 'alert'],
    type: 'text',
    default: 'https://ntfy.sh',
    category: TELEMETRY_CATEGORY
  },
  {
    // M857 (WF7). Off while empty, and never a default: the address is the
    // person's own (a Slack or Discord incoming webhook, a relay of theirs).
    // The alert carries what the phone's does, scrubbed and counted
    // (main/webhook-alerts.ts). Not planWritable, and on the verb executor's
    // OUTWARD_DESTINATIONS (verb-table.ts): no agent line, workflow node or
    // imported canvas chooses where this app sends words.
    id: 'remote.alertWebhook',
    label: 'Alerts: webhook address',
    description: 'when an agent is waiting on you and you are away from your Mac, post its name and question to this address, such as a Slack or Discord incoming webhook; secrets are replaced and counted and paths are cut to a name first; https only, or http to this Mac; only you can set it; empty is off; tc webhook-test sends a test',
    keywords: ['webhook', 'slack', 'discord', 'alert', 'notification', 'away', 'remote', 'post', 'chat'],
    type: 'text',
    default: '',
    category: TELEMETRY_CATEGORY
  },
  {
    // M532 (G2). Inbound, so its own switch and off by default: a phone
    // button answers a waiting agent. Allow ONCE only, never for a plan or a
    // credential ask, one code per request that expires (main/phone-answers.ts).
    // Not planWritable: an agent never turns on a door that answers agents.
    id: 'remote.phoneAnswers',
    label: 'Phone alerts: answer from the phone',
    description: 'add Allow once and Deny buttons to a phone alert for an agent asking permission; the alert names the tool, not its command; each button works once and expires after 10 minutes; anyone who knows the topic, and the ntfy server itself, could press them, so the topic must be at least 20 random characters',
    keywords: ['phone', 'ntfy', 'approve', 'allow', 'deny', 'answer', 'remote', 'button'],
    type: 'boolean',
    default: false,
    category: TELEMETRY_CATEGORY
  },
  {
    id: 'remote.alertIdleMinutes',
    label: 'Phone alerts: after this many idle minutes',
    description: 'push only when this Mac has had no keyboard or mouse input for this long; 0 pushes whenever the window is not in front',
    keywords: ['phone', 'ntfy', 'idle', 'away', 'minutes', 'alert'],
    type: 'number',
    default: 3,
    min: 0,
    max: 120,
    category: TELEMETRY_CATEGORY
  },
  {
    // M112. A separate decision from the DSN because it fails differently: a
    // JS event is scrubbed field by field (main/telemetry.ts); a native dump
    // is process memory, which no scrubber reads.
    id: 'telemetry.nativeCrashes',
    label: 'Include native crash dumps',
    description: 'a dump is process memory and can contain what a terminal showed or a token this app held, so it is off unless you accept that',
    keywords: ['minidump', 'crash', 'native', 'node-pty', 'telemetry', 'privacy'],
    type: 'boolean',
    default: false,
    category: TELEMETRY_CATEGORY
  },
  {
    // M123, turned ON by default at 6.0 (M474): an unsigned build cannot
    // swap itself, so without the notice nobody hears a fix exists. Still
    // never planWritable: a plan that could flip a launch-time network call
    // has the shape of exfiltration, the same reason telemetry's keys carry
    // no flag (`verify:meta update.1`). The call is one anonymous GET of the
    // public releases list and sends nothing; it is a NOTICE — nothing is
    // downloaded or installed.
    id: 'update.checkOnLaunch',
    label: 'Check for updates at launch',
    description: 'ask GitHub once at launch whether a newer release exists; nothing is downloaded or installed; the notice says where',
    keywords: ['update', 'release', 'version', 'github', 'launch', 'newer', 'check'],
    type: 'boolean',
    default: true,
    category: UPDATES_CATEGORY
  },
  // M496. The cut list's hidden surfaces, off by default. Never planWritable: a
  // plan should not grow or shrink the product a person chose.
  // Off hides the doors that MINT one; an object already on a canvas still
  // opens, edits and exports (shared/labs.ts says which rows each one hides).
  // M642 (lane W). Simple and Full. Off (Simple) is the default a new person
  // meets; shared/labs.ts says which surfaces also need it. First in the
  // category so the Settings page leads with it. Never planWritable, for the
  // same reason as the labs below.
  {
    id: 'labs.full',
    label: 'Turn on every extra (Full mode)',
    description: 'turn on every extra below at once (tournaments, flowchart shapes, the night film and fork); off, the app keeps to agents, tasks, attention and review, and each extra can still be turned on by itself',
    keywords: ['full', 'simple', 'mode', 'advanced', 'everything', 'beginner', 'tournament', 'flowchart', 'film', 'labs'],
    type: 'boolean',
    default: false,
    category: LABS_CATEGORY
  },
  {
    id: 'labs.accounts',
    label: 'Show accounts and sharing',
    description: 'show the account menu, the People page and the sign-in and share rows, which need a configured accounts server',
    keywords: ['account', 'sign in', 'login', 'share', 'team', 'people', 'presence', 'supabase', 'labs'],
    type: 'boolean',
    default: false,
    category: LABS_CATEGORY
  },
  {
    id: 'labs.toolbox',
    label: 'Show the toolbox and memory panels',
    description: 'offer Open toolbox and Open memory…; one already on a canvas still works',
    keywords: ['toolbox', 'tools', 'permissions', 'memory', 'decided', 'labs'],
    type: 'boolean',
    default: false,
    category: LABS_CATEGORY
  },
  // M642. The three other surfaces Simple hides. M901: each is an EXTRA, off
  // by default and turned on by itself, or with every other extra by Full mode.
  {
    id: 'labs.tournament',
    label: 'Show tournaments',
    description: 'an extra: offer Run as a tournament on a task; one already running keeps its stop, pick and judge rows',
    keywords: ['tournament', 'race', 'compete', 'agents', 'bracket', 'labs', 'full'],
    type: 'boolean',
    default: false,
    category: LABS_CATEGORY
  },
  {
    id: 'labs.flowcharts',
    label: 'Show flowchart shapes',
    description: 'an extra: offer the Add a step, decision and other shape rows and Import a Mermaid flowchart; shapes already on a canvas still edit and export',
    keywords: ['flowchart', 'shape', 'diagram', 'mermaid', 'process', 'decision', 'labs', 'full'],
    type: 'boolean',
    default: false,
    category: LABS_CATEGORY
  },
  {
    id: 'labs.film',
    label: 'Show the night film',
    description: 'an extra: offer Render last night as a film in the palette; the morning card keeps its own button',
    keywords: ['film', 'video', 'night', 'time-lapse', 'timelapse', 'mp4', 'labs', 'full'],
    type: 'boolean',
    default: false,
    category: LABS_CATEGORY
  },
  {
    // M682. Like the three above: an extra (M901), off until turned on.
    id: 'labs.fork',
    label: 'Show fork from a turn',
    description: 'an extra: offer fork from here on an agent\'s answer, which branches a new worktree and chat from that point',
    keywords: ['fork', 'branch', 'turn', 'worktree', 'resume', 'labs', 'full'],
    type: 'boolean',
    default: false,
    category: LABS_CATEGORY
  },
  {
    // M847 (AG4). Off by default: these chat rows were proven against the real
    // CLIs with a scripted model, and each still owes one real signed-in turn
    // (docs/manual/owed-checks.md). Not `full`: it is a preview, not a surface.
    id: 'labs.agents',
    label: 'Show more agents in chat (preview)',
    description: 'offer chat panels for Gemini CLI, OpenCode and a custom ACP agent command when they are installed; each has been tested against recordings and still needs one real signed-in turn',
    keywords: ['agents', 'gemini', 'opencode', 'acp', 'agent client protocol', 'chat', 'preview', 'labs'],
    type: 'boolean',
    default: false,
    category: LABS_CATEGORY
  },
  {
    // M1040. The switch the One zoom run builds behind (docs/eight/RUN.md). On for everybody since M1407.
    // The description says what a person gets TODAY; a lane that puts a surface
    // behind it changes this sentence in the same pull request.
    id: 'labs.oneZoom',
    label: 'Show your rooms',
    description: 'your rooms, where a lead runs agents on what you ask for; off shows the canvas, and the rooms give out no new work until this is on again',
    keywords: ['new', 'design', 'one zoom', 'room', 'rooms', 'floor', 'canvas', 'redesign', 'labs'],
    type: 'boolean',
    default: true,
    category: LABS_CATEGORY
  },
  {
    id: 'voice.aloud',
    label: 'Read the lead’s answers aloud',
    description: 'in the new design, when you ask something in the menu bar panel the answer is also spoken, by a voice of this Mac',
    keywords: ['voice', 'speak', 'aloud', 'sound', 'menu bar', 'lead', 'new design'],
    type: 'boolean',
    default: false,
    category: ONE_ZOOM_CATEGORY
  },
  {
    id: 'one.light',
    label: 'Light when something happens',
    description: 'in your rooms, show handed-over work travelling, a break, a fix and an accepted change with light where it happened',
    keywords: ['light', 'motion', 'animation', 'effects', 'new design', 'rooms'],
    type: 'boolean',
    default: true,
    category: ONE_ZOOM_CATEGORY
  },
  {
    // Off until a person asks: an app that begins to make sounds by itself is a fault.
    id: 'one.sound',
    label: 'Sounds',
    description: 'in your rooms, one quiet sound when an agent needs you, when work breaks, is fixed or is accepted; never, only while another window is in front, or always',
    keywords: ['sound', 'audio', 'chime', 'notification', 'quiet', 'new design', 'rooms'],
    type: 'enum',
    values: ['off', 'behind', 'on'],
    default: 'off',
    category: ONE_ZOOM_CATEGORY
  },
  {
    // M446. A list of `id<TAB>chord`, not a record: SettingValue has no object,
    // and parsePreferences already checks a list of strings. The Keyboard page
    // is the editor. A plan must not rebind the canvas out from under a person.
    id: 'keyboard.overrides',
    label: 'Keyboard shortcuts',
    description: 'chords you re-recorded; a canvas chord still needs the Command key',
    keywords: ['keyboard', 'shortcut', 'chord', 'hotkey', 'accelerator', 'rebind'],
    type: 'list',
    default: [],
    category: KEYBOARD_CATEGORY
  }
]

export function settingDef(id: string): SettingDef | undefined {
  return SETTINGS.find((d) => d.id === id)
}

/** Declaration order within a category is menu and palette order. */
export function settingsInCategory(category: string): SettingDef[] {
  return SETTINGS.filter((d) => d.category === category)
}

/**
 * The stored map is SPARSE — it holds only what the user changed — so every
 * read goes through here. A missing entry is not a missing setting; it is a
 * setting still at its default, which is the overwhelmingly common case and
 * the reason the file does not grow a key per toggle per user.
 */
export function resolveSetting(
  persisted: Record<string, SettingValue>,
  id: string
): SettingValue {
  const def = settingDef(id)
  if (def === undefined) return false
  const value = persisted[id]
  return value === undefined ? def.default : value
}
