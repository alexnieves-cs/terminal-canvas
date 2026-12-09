# M763: an unshared presence room names its owner

Refactor audit finding 2. **Latent:** presence only runs with `TC_PRESENCE_URL` set, and
multiplayer is held until after the launch, so no released build was exposed.

**The bug.** An unshared workspace joined the room `tc:workspace:<local id>`, and the comment
called that "its per-machine room". But local ids are not per machine: every install's first
workspace is `w1` (`DEFAULT_WORKSPACE_ID`), and later ones count up the same way.
`server/collab/auth.ts` admitted any signed-in person to any such room. So two strangers with
presence on met in one `w1` room, and each read the other's roster: display name, agent states,
and panel titles (scrubbed by `redactSecrets`, but a title is still private).

**The fix.**
- `shared/canvas-ops.ts` gains `workspaceRoomName` and `parseWorkspaceRoom`, the one place both
  sides spell a room: `tc:workspace:<share uuid>` for a shared workspace (unchanged) and
  `tc:workspace:<owner uuid>:<local id>` for an unshared one.
- `bootstrap/presence-wiring.ts` names our own rooms with `account.currentUserId()`, read at use,
  so signing in or switching account renames the room and the hub's reconcile moves to it.
- Observer mode (the Team view watching a teammate) joins THEIR room: the hub gains
  `observedDocName(userId, workspaceId)`, which the wiring builds from the teammate's id. Before,
  it reused our own `docName`, which also consulted OUR share map for THEIR workspace id.
- The server admits an unshared room's owner, and anyone else only when the new
  `public.shares_org_with(p_user)` RPC (migration `20261209120000_shares_org_with.sql`, a
  boolean door to the accounts migration's `private.shares_org`) says they share an organization.
  The old unowned name is refused with "this room names no owner; update Terminal Canvas".
- `verify:canvas-sync cs.auth.3` (owner in, org member in, stranger out, old name out) and
  `cs.room.1` (two people's `w1` are two rooms; a share's room is the same whoever names it).

**Review.** A fresh-context security read found no way into a room the caller should not reach,
and the migration safe. Its one fix is in: only the observer path reads a uuid-shaped workspace id
as a share (`observing: true`), so our own local workspace with a uuid-like id keeps its room.
Two older gaps it raised are left for the multiplayer launch, not this PR: awareness is
client-asserted, so an org member in a room could post a presence entry claiming another user id
(the Team snapshot is safe, its key is bound server-side); and org membership is checked only at
connect, so a removed member keeps an open socket until it drops.

**Owed when multiplayer is switched on:** apply the migration to the Supabase project and deploy
the collab server together with the app build, since an old app's unowned room name is refused
by the new server and a new app's owned name is refused by the old one. Nothing is deployed today.
