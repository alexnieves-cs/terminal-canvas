# M804: @sentry/electron 7 to 8, with nothing collected by default

**Part of RL7** (Dependabot triage, lane RL, EL lock). Dependabot's #137 bumps `@sentry/electron`
from 7.18.0 to 8.5.0. It could not go green as it stood: the build failed on one line, and the line
it failed on hid a privacy change.

**What 8.0 changed that matters here.** Read from the 8.5.0 package's own changelog and types
(docs.sentry.io is not reachable from the cloud runners, so the installed `.d.ts` files are the
source):

- The underlying Sentry JavaScript SDKs move to v11.
- `sendDefaultPii` is gone from the Electron options type. Its replacement is `dataCollection`
  (in `@sentry/core`), and every one of its categories defaults to ON: user info, cookies, HTTP
  headers and bodies, URL query parameters, GraphQL, gen AI and MCP inputs and outputs, database
  query data, queue arguments, stack frame variables and five lines of source context per frame.
- Tracing defaults to stream mode and OpenTelemetry setup is off by default. Neither matters here:
  the app installs no tracing integration.

**The trap.** Deleting the `sendDefaultPii: false` line is enough to make the build pass, and it
would have turned every category on. Nothing in the suites would have gone red. `scrubEvent`
(the allowlist in `main/telemetry.ts`) would still have dropped most of it from error events, but
it is meant to be the second layer, not the only one.

**The change.**

- `src/shared/telemetry-collection.ts` holds `NO_DATA_COLLECTION`: every category of the 8.5.0
  `DataCollection` type, each off (`httpBodies: []`, `frameContextLines: 0`). Plain data with no
  SDK import, so main and the renderer share one copy.
- Main's `init()` (`bootstrap/telemetry-init.ts`) passes it in place of `sendDefaultPii: false`.
  The renderer's `init()` (`renderer/main.tsx`) passes it too; it never set `sendDefaultPii`, so
  under 8 it would have taken the collect-everything defaults.
- Everything else stays: `defaultIntegrations: false` with the named list, Classic IPC,
  `beforeSend: scrubEvent`, no breadcrumbs. `hookupIpc` from `preload-namespaced` still exists in 8.

**Checks.** `verify:meta telemetry.collect.1` (new): both `init()` calls pass
`dataCollection: NO_DATA_COLLECTION` and neither names `sendDefaultPii`, and the constant names
every key of the INSTALLED SDK's `DataCollection` interface with each one off. A later SDK that
adds a category (on by default) turns it red. It reads text, so it cannot prove the SDK honours the
object, only that nothing is left at a default. `telemetry.3` and `telemetry.5` stay green.

**Unchanged and still owed.** Telemetry stays off unless a person enters a DSN (`PROJECT_DSN` is
empty), so no envelope has crossed the wire in CI before or after this change. The end-to-end hand
check owed since M112 (`docs/load-bearing.md`) still covers the transport.
