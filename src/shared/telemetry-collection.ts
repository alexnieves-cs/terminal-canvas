/**
 * M804. What the Sentry SDK may collect on its own: nothing.
 *
 * `@sentry/electron` 8 removed `sendDefaultPii` and replaced it with
 * `dataCollection`, whose defaults are the OPPOSITE of the old
 * `sendDefaultPii: false`: every category is on unless named off. Leaving
 * the option out after the upgrade would have widened what a crash report
 * carries with no error and no red suite, so each category is written down
 * here as off. `scrubEvent` (main/telemetry.ts) still runs on every event
 * and is the real allowlist; this is the layer under it, so the SDK never
 * gathers the data in the first place.
 *
 * Plain data with no `@sentry` import, so the renderer and main share one
 * copy (`verify:meta telemetry.3` keeps the SDK out of byte-holding
 * modules, and a constant needs no SDK). Both `init()` calls pass it.
 * A category the SDK adds later defaults to on; `verify:meta
 * telemetry.collect.1` pins that this object names every key of the
 * installed SDK's `DataCollection` type, so an upgrade that adds one goes red.
 */
export const NO_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [] as Array<'incomingRequest' | 'outgoingRequest' | 'incomingResponse' | 'outgoingResponse'>,
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 0
}
