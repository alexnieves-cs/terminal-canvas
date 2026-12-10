/**
 * M857 (WF7). ALERTS WHERE THEY ALREADY LOOK: a webhook the person supplies.
 *
 * When an agent starts waiting on a person who is away from the Mac, one
 * POST to an address the person pasted into Settings: a Slack or Discord
 * incoming webhook, a chat bridge, their own small server. It is the phone
 * alert's twin (phone-alerts.ts) and keeps every rule that one keeps, because
 * it sends the same canvas words off the machine:
 *
 * - **The words pass `outward`** through `phoneText` (twice, around a cut of
 *   every path), so a token is replaced and COUNTED, and a label that is a
 *   directory leaves as its basename. The count rides in the payload
 *   (`redacted`) and in main's log line, so the person can see it.
 * - **Nothing else rides.** The label, the agent's one question or the
 *   vocabulary's "needs you" sentence, and the count. No panel id, command
 *   or output tail.
 * - **The address is the person's own setting, never a default.** Empty is
 *   off; https only, or plain http to this Mac itself (a local relay or a
 *   test endpoint), no user or password in it, no fragment. It is not
 *   planWritable, and the verb executor refuses it by name
 *   (`OUTWARD_DESTINATIONS` in verb-table.ts), so an agent line, a workflow
 *   node or an imported canvas's workflow can never choose where this app
 *   sends words. A canvas file and a kit carry no settings at all.
 * - **Throttled** like the phone: once per panel in ten minutes, twelve an
 *   hour, and only once the Mac has been idle for the phone's idle setting.
 *   A redirect is refused (`redirect: 'error'`): a 30x would resend the body
 *   wherever it points.
 *
 * The payload carries the sentence under both `text` (Slack, Mattermost,
 * Google Chat) and `content` (Discord), so the common incoming webhooks show
 * it without a translator. Plain node; `verify:mcp hook.*` runs it against a
 * real local endpoint.
 */
import { phoneText, isAway, HOURLY_MAX, PER_PANEL_MS, type Post } from './phone-alerts'
import { needsYouCount, needsYouNamed } from '../shared/attention-words'

export interface WebhookSettings {
  /** The person's webhook address; empty means off. */
  url: string
  /** The phone's idle setting, shared: one sense of "away" for both doors. */
  idleMinutes: number
}

export interface WebhookPayload {
  /** One sentence: `claude needs you: May I run Bash?`. */
  text: string
  /** The same sentence, for Discord. */
  content: string
  event: 'needs-you' | 'waiting' | 'test'
  app: 'Terminal Canvas'
  /** How many secrets `outward` replaced in what is above. */
  redacted: number
}

const SOURCE = 'webhook alert'
const URL_MAX = 2048
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** The address, if it is one this app will post to; null otherwise. */
export function validWebhook(raw: string): URL | null {
  const text = raw.trim()
  if (text === '' || text.length > URL_MAX) return null
  let url: URL
  try { url = new URL(text) } catch { return null }
  const local = url.protocol === 'http:' && LOOPBACK.has(url.hostname)
  if (url.protocol !== 'https:' && !local) return null
  if (url.username !== '' || url.password !== '' || url.hash !== '') return null
  return url
}

/**
 * The one payload builder. A terminal's label is its COMMAND line, which can
 * carry arguments (a connection string, a flag with a key in it), so only its
 * first word's basename rides, as on the phone.
 */
export function webhookPayload(label: string, body?: string): WebhookPayload {
  let text: string
  let redacted: number
  if (body === undefined) {
    const program = phoneText(label.trim().split(/\s+/)[0] ?? '', SOURCE)
    text = needsYouNamed(program.text || 'An agent')
    redacted = program.redacted
  } else {
    const name = phoneText(label, SOURCE)
    const said = phoneText(body, SOURCE)
    const who = name.text || 'An agent'
    text = said.text === '' ? needsYouNamed(who) : `${needsYouNamed(who)}: ${said.text}`
    redacted = name.redacted + said.redacted
  }
  return { text, content: text, event: 'needs-you', app: 'Terminal Canvas', redacted }
}

export type WebhookOutcome = 'send' | 'failed' | 'off' | 'bad-url' | 'not-idle' | 'throttled'

export interface WebhookAlerts {
  entered(panelId: string, label: string, body?: string): Promise<WebhookOutcome>
  waiting(count: number): void
  tick(): Promise<'send' | 'skip' | 'failed'>
  test(): Promise<{ ok: true } | { ok: false; reason: string }>
}

export const WEBHOOK_TEST_GAP_MS = 60 * 1000

export function createWebhookAlerts(deps: {
  settings: () => WebhookSettings
  idleSeconds: () => number
  post: Post
  now?: () => number
  log?: (line: string) => void
}): WebhookAlerts {
  const now = deps.now ?? Date.now
  const sent: Array<{ panelId: string; at: number }> = []
  let waitingCount = 0
  let spellSent = false
  let lastTest = -Infinity
  let badLogged: string | null = null
  const hourly = (at: number): number => sent.filter((x) => at - x.at < 60 * 60 * 1000).length
  const send = async (url: URL, payload: WebhookPayload): Promise<boolean> => {
    try {
      const r = await deps.post(url.href, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), redirect: 'error' })
      // The host only: the path of a Slack or Discord address IS its secret.
      deps.log?.(r.ok
        ? `[webhook] ${payload.event} alert sent to ${url.host}, ${payload.redacted} secret${payload.redacted === 1 ? '' : 's'} replaced`
        : `[webhook] ${url.host} answered ${r.status}`)
      return r.ok
    } catch (error: unknown) {
      // The error's NAME only: its message can carry the URL, and the URL is a credential.
      deps.log?.(`[webhook] post failed: ${error instanceof Error ? error.name : 'error'}`)
      return false
    }
  }
  return {
    async entered(panelId, label, body) {
      const s = deps.settings()
      if (s.url.trim() === '') return 'off'
      const url = validWebhook(s.url)
      if (url === null) {
        // Once per address: a mistyped address would otherwise read as "no alerts" with nothing anywhere.
        if (badLogged !== s.url) { badLogged = s.url; deps.log?.('[webhook] the address in Settings is not one this app posts to (https://, or http:// to this Mac, with no user, password or fragment); tc webhook-test says why') }
        return 'bad-url'
      }
      if (!isAway(deps.idleSeconds(), s.idleMinutes)) return 'not-idle'
      const at = now()
      if (sent.some((x) => x.panelId === panelId && at - x.at < PER_PANEL_MS) || hourly(at) >= HOURLY_MAX) return 'throttled'
      // Recorded before the send, so two entries in one tick cannot both pass.
      sent.push({ panelId, at })
      spellSent = true
      while (sent.length > 0 && at - sent[0]!.at > 60 * 60 * 1000) sent.shift()
      return (await send(url, webhookPayload(label, body))) ? 'send' : 'failed'
    },
    waiting(count) {
      if (count <= 0) spellSent = false
      waitingCount = Math.max(0, count)
    },
    async tick() {
      if (waitingCount === 0 || spellSent) return 'skip'
      const s = deps.settings()
      const url = validWebhook(s.url)
      const at = now()
      if (url === null || !isAway(deps.idleSeconds(), s.idleMinutes) || hourly(at) >= HOURLY_MAX) return 'skip'
      spellSent = true
      sent.push({ panelId: '*summary', at })
      while (sent.length > 0 && at - sent[0]!.at > 60 * 60 * 1000) sent.shift()
      const text = needsYouCount(waitingCount)
      return (await send(url, { text, content: text, event: 'waiting', app: 'Terminal Canvas', redacted: 0 })) ? 'send' : 'failed'
    },
    async test() {
      const at = now()
      // The critic's finding: any process with the socket can ask for a test,
      // so a test never counts toward the hourly budget (an agent asking every
      // minute would otherwise use it up and silence the real alerts). Its own
      // gap of a minute is its only limit.
      if (at - lastTest < WEBHOOK_TEST_GAP_MS) return { ok: false, reason: 'a test alert was sent less than a minute ago' }
      const s = deps.settings()
      if (s.url.trim() === '') return { ok: false, reason: 'no webhook is set; Settings ▸ Privacy & export ▸ Alerts: webhook address' }
      const url = validWebhook(s.url)
      if (url === null) return { ok: false, reason: 'the webhook must be an https:// address (or http:// to this Mac) with no user, password or fragment' }
      lastTest = at
      const text = 'Terminal Canvas alerts work. You will hear here when an agent is waiting on you and you are away from your Mac.'
      return (await send(url, { text, content: text, event: 'test', app: 'Terminal Canvas', redacted: 0 }))
        ? { ok: true }
        : { ok: false, reason: 'the webhook did not accept the alert; check the address and your network' }
    }
  }
}
