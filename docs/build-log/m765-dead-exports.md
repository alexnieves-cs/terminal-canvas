# M765: dead exports deleted

Refactor audit finding 4 (the code half; the unused dependency went in M762).

**How they were found.** knip lists ~840 unused exports, but most are test seams: verify
scripts load `src` modules through esbuild `buildSync`, which knip cannot follow. So every
reported name was grepped as a whole word across `src/`, `scripts/` and `server/`, and only names
that appear once, at their own definition, were taken. That left 37. One,
`ScrollbackSearchHit` in `shared/ipc-contract.ts`, is left for the IPC lock's PR (M769). The other
36 are deleted here, each with its doc comment, by a TypeScript-AST script rather than by hand,
plus the imports only they used (`existsSync` in `event-log.ts`, `IPC_EVENTS` in `panel-kits.ts`,
`SHAPE_SIZE` in `flow-convert.ts`, `TONE_NEEDS_YOU` in `orchestration-live.ts`).

Deleted: `hasEventLog`, `KITS_CHANGED_EVENT`, `useAgentLinks`, `agentLinksLayerVersion`,
`REASON_CHAT_PENDING` (its two comments kept above `reasonChatPending`, which they describe),
the `REASON_CHAT_NO_CODEX` re-export, `conversationClaimed`, `withMintSizes`, `kitOutputs`,
`soloKitNames`, `poolActivity`, `ORCH_LIVE_NEEDS_YOU`, `filterBySelection`, `getMachineCost`,
`listMachineCosts`, `clearRateLimit`, `getRateLimit`, `getSubagents`, `getToolbox`,
`MachineSparkline`, `forgetCloudLaneLocally`, `clearPools`, `getAgentWorldVersion`, `layoutFor`,
`sceneryOut`, `DONE_RING_MS`, `ANNOUNCE_GAP_MS`, `addedByFile`, `reviewIdentityKey`, `portKey`,
`INERT_VM_PROBE`, `vmLaneWords`, `WATCH_TRIGGER_KINDS`, and the types `TaskEvidenceDoors`,
`LiveCapture`, `IncomingWorkflowGraph`.

**Not done:** the audit's small duplicate blocks (finding 10) stay. Each is under 25 lines and
sits beside a reason to differ (the World's flat room, two transcript parsers), so merging them
would cost more review than it saves.
