/**
 * M100. A TEAMMATE is a persistent identity with a scope, not a spawned
 * process: a name, a brief (the system prompt it carries on every spawn),
 * its own memory, the skills it may read, the PLACES it may touch, the
 * services it may spend (M102), and whether it may message and be scheduled
 * (M101). Saved top level beside `presets` and `templates` in `layout.json`
 * with the record rules: absent is every pre-existing file; a malformed
 * record is dropped by name and the collection survives; an absent optional
 * field stays absent through every copy site (`carryTeammate`).
 *
 * The three permissions are three LISTS, not one flag, because they fail
 * differently: a wrong folder leaks a file, a wrong service spends a
 * credential, a wrong schedule runs unattended. A `trusted` boolean would
 * hide which one the user actually granted.
 *
 * Pure; `verify:teammates record.1`, `verify:layout teammate.1–.2`.
 */
import type { AgentBackend } from './agent-backends'
import type { SkillKey } from './skills'

/** Which CLI, and which of its models. With neither, nothing is chosen. A model with no backend is the default one's; an absent model is the CLI's own choice. */
export interface EngineChoice { backend?: AgentBackend; model?: string }

/** M1250. What an agent runs on, and who chose it (`agent-engine.ts`). */
export interface AgentEngine extends EngineChoice {
  by: 'you' | 'lead'
  at: number
  /** One line, as it is shown. */
  why?: string
  /** The person's for good: the lead leaves it alone. */
  fixed?: true
  /** What was chosen before, so that the change can be undone. Empty: nothing was. */
  before?: EngineChoice & { fixed?: true }
}

export interface PersistedTeammate {
  id: string
  name: string
  /** The system prompt appended on every spawn (the M81 supervisor rule). Empty is allowed. */
  brief: string
  /** Absolute folders. The ONLY folders this teammate may touch; empty means none. */
  places: string[]
  /** Service ids it may spend through the broker (M102). */
  services: string[]
  /**
   * M131. Skills assigned from the shelf, by key. ABSENT — never an empty
   * array — is the pre-M131 record and every teammate nobody has assigned a
   * skill to; `carryTeammate` writes the key only when present, the same
   * rule every other optional field in this record follows. A project-scoped
   * key outside the teammate's places is dropped from the brief and refused
   * at the assign door (`main/skill-assign.ts`), never silently widened.
   */
  skills?: SkillKey[]
  /** M1250. Absent: the task's backend, or the app's default, and the CLI's own model. */
  engine?: AgentEngine
  /** The slug of its own memory file under `userData/memory/teammates`. */
  memory: string
  /** Panel ids of its chats, newest last. */
  chats: string[]
  messaging: boolean
  scheduling: boolean
}

/** The newest kept; a roster, not a history. */
export const TEAMMATES_MAX = 50

/** The default backend is written down here, unlike in a panel's record: chosen for the agent, it is kept to on a task that names another. */
export const carryChoice = (e: EngineChoice): EngineChoice => ({ ...(e.backend === undefined ? {} : { backend: e.backend }), ...(e.model === undefined ? {} : { model: e.model }) })
const carryBefore = (b: NonNullable<AgentEngine['before']>): NonNullable<AgentEngine['before']> => ({ ...carryChoice(b), ...(b.fixed === true ? { fixed: true as const } : {}) })

/** Every field copied by value; no key is ever written `undefined`. */
export function carryTeammate(t: PersistedTeammate): PersistedTeammate {
  return {
    id: t.id,
    name: t.name,
    brief: t.brief,
    places: [...t.places],
    services: [...t.services],
    ...(t.skills !== undefined ? { skills: [...t.skills] } : {}),
    ...(t.engine === undefined ? {} : { engine: { ...carryChoice(t.engine), by: t.engine.by, at: t.engine.at, ...(t.engine.why === undefined ? {} : { why: t.engine.why }), ...(t.engine.fixed === true ? { fixed: true as const } : {}), ...(t.engine.before === undefined ? {} : { before: carryBefore(t.engine.before) }) } }),
    memory: t.memory,
    chats: [...t.chats],
    messaging: t.messaging,
    scheduling: t.scheduling
  }
}

/** A new teammate has NO places, no services, no skills and no schedule: nothing is granted by default. */
export function emptyTeammate(id: string, name: string): PersistedTeammate {
  return { id, name, brief: '', places: [], services: [], memory: id, chats: [], messaging: false, scheduling: false }
}

/** `chat as ada` — the sheet's row and the chrome's word. */
export function teammateWord(t: PersistedTeammate): string {
  return t.name.trim() === '' ? t.id : t.name
}
