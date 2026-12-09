/**
 * Who is connecting, and what they may do in the room they asked for — the
 * collab server's onAuthenticate, as a function that takes `fetch` so
 * verify:canvas-sync drives it with no Supabase.
 *
 * Two questions, both asked AS THE CONNECTING PERSON with their own token:
 *
 *   GET  /auth/v1/user               is the token a live Supabase session?
 *   POST /rest/v1/rpc/workspace_role what is their role in this share?
 *   POST /rest/v1/rpc/shares_org_with do they share an organization with this
 *                                    unshared room's owner? (M763, observer mode)
 *
 * No service key lives here. The role is RLS's answer
 * (supabase/migrations/20260924140000_workspace_shares.sql), so this server
 * holds nothing that could answer for someone else.
 *
 * Document names:
 *   tc:workspace:<uuid>              a SHARED workspace — members only, role from the share;
 *   tc:workspace:<owner>:<local id>  an unshared workspace's presence room (presence-hub.ts):
 *                                    its owner, or someone in an organization with them
 *                                    (the Team view's observer), role null — awareness
 *                                    flows, and the only doc write allowed is their own
 *                                    Team snapshot.
 * The pre-M763 `tc:workspace:<local id>` is refused: local ids repeat across
 * installs (every first workspace is `w1`), so that room was shared by strangers.
 * canvas-ops.ts `workspaceRoomName` mints both shapes.
 */
import { parseWorkspaceRole, parseWorkspaceRoom, type WorkspaceRole } from '../../src/shared/canvas-ops'

export interface CollabContext {
  userId: string
  /** Null in an unshared presence room. */
  role: WorkspaceRole | null
  shareId: string | null
}

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) =>
  Promise<{ status: number; text(): Promise<string> }>

export interface CollabAuthConfig { supabaseUrl: string; anonKey: string; fetch: Fetch }

/** Hocuspocus answers a thrown `{ reason }` with permission-denied and that reason. */
export class Refused extends Error {
  readonly reason: string
  constructor(reason: string) { super(reason); this.reason = reason }
}

export function createCollabAuth(config: CollabAuthConfig): (token: string, documentName: string) => Promise<CollabContext> {
  const base = config.supabaseUrl.replace(/\/+$/, '')
  const headers = (token: string): Record<string, string> => ({ apikey: config.anonKey, authorization: `Bearer ${token}` })
  const json = async (res: { text(): Promise<string> }): Promise<unknown> => {
    try { return JSON.parse(await res.text()) as unknown } catch { return undefined }
  }
  return async (token, documentName) => {
    const room = parseWorkspaceRoom(documentName)
    if (room === null) throw new Refused(/^tc:workspace:[A-Za-z0-9_-]{1,64}$/.test(documentName) ? 'this room names no owner; update Terminal Canvas' : 'not a Terminal Canvas room')
    if (typeof token !== 'string' || token === '') throw new Refused('sign in first')
    let user: { status: number; text(): Promise<string> }
    try {
      user = await config.fetch(`${base}/auth/v1/user`, { method: 'GET', headers: headers(token) })
    } catch {
      throw new Refused('the account server could not be reached')
    }
    if (user.status !== 200) throw new Refused('the session is not valid')
    const body = await json(user)
    const userId = typeof body === 'object' && body !== null ? (body as { id?: unknown }).id : undefined
    if (typeof userId !== 'string') throw new Refused('the session names no user')
    if (room.kind === 'own') {
      if (room.ownerId === userId) return { userId, role: null, shareId: null }
      // Observer mode: someone else's unshared room, only across an organization.
      let o: { status: number; text(): Promise<string> }
      try {
        o = await config.fetch(`${base}/rest/v1/rpc/shares_org_with`, {
          method: 'POST', headers: { ...headers(token), 'content-type': 'application/json' }, body: JSON.stringify({ p_user: room.ownerId })
        })
      } catch {
        throw new Refused('the account server could not be reached')
      }
      if (o.status === 200 && (await json(o)) === true) return { userId, role: null, shareId: null }
      throw new Refused('you are not in an organization with this person')
    }
    const shareId = room.shareId
    let r: { status: number; text(): Promise<string> }
    try {
      r = await config.fetch(`${base}/rest/v1/rpc/workspace_role`, {
        method: 'POST', headers: { ...headers(token), 'content-type': 'application/json' }, body: JSON.stringify({ p_share: shareId })
      })
    } catch {
      throw new Refused('the account server could not be reached')
    }
    const role = r.status === 200 ? parseWorkspaceRole(await json(r)) : undefined
    if (role === undefined) throw new Refused('you are not a member of this workspace')
    return { userId, role, shareId }
  }
}
