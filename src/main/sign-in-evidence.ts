/**
 * M643 (lane W). The setup doctor's one new fact: is there EVIDENCE that an
 * agent CLI has been signed in?
 *
 * Most failed first runs are a CLI that is installed and signed out: the
 * panel opens, prints a login prompt, and reads as the app being broken. The
 * first-run card can say so before the first task, but only as far as this
 * module can see without touching a secret:
 *
 * - **Existence only.** It asks whether a credentials file, a keychain item or
 *   an environment variable NAME exists. It never opens the file, never asks
 *   the keychain for the password (`find-generic-password` without `-w` or
 *   `-g` returns attributes and does not prompt), and never reads a value.
 *   Nothing here crosses the bridge except the two words below.
 * - **Two words, and a third that is silence.** `found` is evidence of a
 *   sign-in; `none` is "looked in every place this CLI is known to keep one,
 *   and found nothing"; undefined is "did not or could not look" (an agent
 *   this table does not know, a keychain that did not answer). `none` is not
 *   "signed out": a CLI can keep its sign-in somewhere this table has not
 *   learned, so the card says "no sign-in found" and never blocks a start.
 *   `onboardingReadiness` still reports `authentication: 'unknown'`: the
 *   first real turn remains the only proof (M180).
 *
 * PURE: every fact is injected, so verify:onboarding answers without a Mac.
 */
import type { CliName, SignInEvidence } from '../shared/env-report'

export interface SignInFacts {
  /** The resolved login environment. Only key names are consulted, and `*_HOME`-style keys for a folder. */
  env: Readonly<Record<string, string>>
  home: string
  exists: (path: string) => boolean
  /** macOS keychain: true/false when it answered, undefined when it did not or this is not a Mac. */
  keychainHas?: (service: string) => boolean | undefined
  /**
   * M841. The file NAMES in a folder, for a CLI that keeps one credentials
   * file per account (Kimi). Undefined when the folder could not be listed, or
   * when this fact was not given: not looked, so never `none`.
   */
  list?: (dir: string) => string[] | undefined
}

interface Source {
  /** Variable NAMES whose presence is a sign-in of its own (an API key, a cloud route). */
  envKeys: readonly string[]
  /** Credential files, relative to the CLI's own folder. */
  files: (f: SignInFacts) => string[]
  keychain?: string
  /** M841. Folders where any `.json` file is a sign-in (one file per account). */
  dirs?: (f: SignInFacts) => string[]
  /**
   * M841. Files that MAY hold a sign-in among other things (a database, a
   * config with an optional key). Opening one to look would be reading a
   * secret, so when nothing above was found and one of these exists, the
   * answer is silence: the card must not tell a signed-in person to sign in.
   */
  opaque?: (f: SignInFacts) => string[]
}

const folder = (f: SignInFacts, key: string, fallback: string): string => {
  const set = (f.env[key] ?? '').trim()
  return (set !== '' ? set : `${f.home}/${fallback}`).replace(/\/+$/, '')
}

/** `$XDG_DATA_HOME` or `~/.local/share`, where the newer CLIs keep their data. */
const dataHome = (f: SignInFacts): string => folder(f, 'XDG_DATA_HOME', '.local/share')
const configHome = (f: SignInFacts): string => folder(f, 'XDG_CONFIG_HOME', '.config')

/**
 * Where each CLI is known to keep a sign-in. A CLI not listed is never judged.
 * M841 (AG2) added a row for every CLI in the support table (agent-support.ts);
 * `verify:onboarding sign-in.1` fails when a row has no place to look. Each
 * place was checked against the vendor's docs on 2026-12-10, and where the
 * vendor does not say, against what its CLI was reported to write (the build
 * log names which). A place this table has wrong reads as `none` or silence,
 * never as a refusal: the card's advice sits beside a toggle that still works.
 */
export const SIGN_IN_SOURCES: Readonly<Partial<Record<CliName, Source>>> = {
  claude: {
    envKeys: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX'],
    files: (f) => [`${folder(f, 'CLAUDE_CONFIG_DIR', '.claude')}/.credentials.json`],
    keychain: 'Claude Code-credentials'
  },
  codex: {
    envKeys: ['OPENAI_API_KEY', 'CODEX_API_KEY'],
    files: (f) => [`${folder(f, 'CODEX_HOME', '.codex')}/auth.json`]
  },
  gemini: {
    envKeys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS', 'GOOGLE_GENAI_USE_VERTEXAI'],
    files: (f) => [`${f.home}/.gemini/oauth_creds.json`]
  },
  // Copilot reads three variables in order, then its keychain item, then falls
  // back to `gh auth token`: a gh sign-in is a Copilot sign-in. The plaintext
  // config.json is only written where there is no keychain, and holds other
  // state too, so it is not evidence.
  copilot: {
    envKeys: ['COPILOT_GITHUB_TOKEN', 'GH_TOKEN', 'GITHUB_TOKEN'],
    files: (f) => [`${folder(f, 'GH_CONFIG_DIR', '.config/gh')}/hosts.yml`],
    keychain: 'copilot-cli'
  },
  // OpenCode takes a provider's key from the environment, or keeps what
  // `opencode auth login` stored: auth.json before its V2, a SQLite database
  // since. The database exists once OpenCode has run at all, so it is opaque.
  opencode: {
    envKeys: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'GITHUB_TOKEN'],
    files: (f) => [`${dataHome(f)}/opencode/auth.json`],
    opaque: (f) => [`${dataHome(f)}/opencode/opencode.db`]
  },
  // Browser login keeps its tokens in the keychain; the file store is what
  // `AGENT_CLI_CREDENTIAL_STORE=file` writes, at either of two paths.
  'cursor-agent': {
    envKeys: ['CURSOR_API_KEY'],
    files: (f) => [`${f.home}/.cursor/auth.json`, `${configHome(f)}/cursor/auth.json`],
    keychain: 'cursor-access-token'
  },
  amp: {
    envKeys: ['AMP_API_KEY'],
    files: (f) => [`${dataHome(f)}/amp/secrets.json`]
  },
  // Kimi Code reads no key from the shell. `/login` writes one file per
  // account under credentials/; a platform key lives in config.toml, among
  // settings everyone has, so that file is opaque.
  kimi: {
    envKeys: [],
    files: () => [],
    dirs: (f) => [`${folder(f, 'KIMI_CODE_HOME', '.kimi-code')}/credentials`],
    opaque: (f) => [`${folder(f, 'KIMI_CODE_HOME', '.kimi-code')}/config.toml`]
  }
}

export function signInEvidence(name: CliName, f: SignInFacts): SignInEvidence | undefined {
  const source = SIGN_IN_SOURCES[name]
  if (source === undefined) return undefined
  if (source.envKeys.some((key) => (f.env[key] ?? '') !== '')) return 'found'
  if (source.files(f).some((path) => f.exists(path))) return 'found'
  if (source.keychain !== undefined && f.keychainHas !== undefined) {
    const has = f.keychainHas(source.keychain)
    if (has === true) return 'found'
    // The keychain is one of this CLI's places and it did not answer: not looked, so not `none`.
    if (has === undefined) return undefined
  }
  for (const dir of source.dirs?.(f) ?? []) {
    const names = f.list?.(dir)
    // A folder that could not be listed is a place not looked in.
    if (names === undefined) return undefined
    if (names.some((name) => name.endsWith('.json'))) return 'found'
  }
  if ((source.opaque?.(f) ?? []).some((path) => f.exists(path))) return undefined
  return 'none'
}
