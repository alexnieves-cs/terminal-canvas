# M803: @xyflow/react 12 to 13

**Part of RL7** (Dependabot triage, lane RL, EL lock). Dependabot's #136 bumps `@xyflow/react` from
12.11.6 to 13.0.3. Its build failed: `applyNodeChanges` is no longer exported.

**What 13.0 changed, read from xyflow's `packages/react/CHANGELOG.md`** (reactflow.dev is not
reachable from the cloud runners) and the 13.0.3 / `@xyflow/system` 1.0.1 type files:

- `onNodesChange` and `onEdgesChange` receive a `NodeChangeset` / `EdgeChangeset` class instead of
  an array, and the React entry no longer exports `applyNodeChanges`. A changeset has
  `getByType()` and `applyTo(nodes)`.
- `fitView` padding: a bare number is now pixels. The old unitless 0.1 is about 4.5%; strings such
  as `'5%'` are the new way. The default is 5%.
- The color mode follows the system (or `data-theme` on `<html>`) by default; `forceColorMode`
  opts out. The `colorMode` prop is gone.
- The stylesheet sits in `@layer xyflow`, so any unlayered app rule now beats it whatever its
  specificity.
- React 18 is the minimum (the app is on 19). Removed: `useHandleConnections`,
  `getHandleConnections`, `nodeClickDistance`, `paneClickDistance`, the UMD build; `useStore` split
  into per-slice stores; `onConnectEnd` reports `to` in flow coordinates. The app uses none of
  these, so nothing else moved.

**The change** (all in `renderer/workflow/WorkflowFlow.tsx`, the library's one door):

- `onNodesChange` takes the changeset and keeps only its `position` and `dimensions` changes, as
  before, applied with `new NodeChangeset(kept).applyTo(current)`. A select or remove change still
  never touches the picture, because the draft owns those.
- The refit's `padding: 0.12` (legacy units, about 5.3%) becomes `'5%'`. `FIT` (`maxZoom: 1`) takes
  the new 5% default, against the old default of 0.1 (about 4.5%): a fit about half a percent looser.
- `forceColorMode="light"`. The app themes the flow through its own variables in `styles.css` on
  top of 12's light base; following `data-theme` would have changed the dots, the selection and
  the minimap mask in the dark theme. Doing that on purpose is a design change, not an upgrade.
- The layer: checked `styles.css`'s global rules against 13's stylesheet. The one that could bite
  (`* { box-sizing: border-box }` against 12's `content-box` controls button) has no partner in 13,
  which dropped that rule. Nothing else of ours targets what xyflow styles.

**Checks.** `npm run typecheck`, the renderer build, `verify:palette` and `verify:styles` (both read
this file as text) green locally. The flow editor's real behaviour (a drag moves the block under
the pointer and commits once on release, wires, the refit) is driven by `verify:panels-product`
in the full run on the Mac runner.

**Owed.** A look at the flow editor by eye in both themes (`npm run shot`): no screenshot gate
exists since M727, so nothing pixel-level checks the layer change.
