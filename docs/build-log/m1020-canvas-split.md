# M1020: Canvas.tsx split by job

`Canvas.tsx` held 3,923 lines and every lane of the One zoom run would have met in it. It is now under
1,000: the hooks in order, and the page they draw.

## How

Twenty-six runs of the component are hooks now. Each was one contiguous run of hook calls, moved verbatim
and called at exactly the position it left, the rule in `src/renderer/canvas/CLAUDE.md`. A script did the
moving and the TypeScript checker wrote each hook's inputs and outputs, so nothing was retyped by hand.

Some refs were read inside a callback above the line that created them. That is legal in one function and an
error once the ref is a hook's argument. `useLateRefs.ts` creates those together at the top; each is still
filled where it always was. That, `panelsRef` and `groupsRef` joining the record they mirror, and
`setHandoffResult` moving above the effect that calls it, are the only lines that changed place.

One answer is fresher than it was. Going to Orchestrate with a whole task selected asks which task that is, and
it used to ask with the workflow runs as they stood at the last page switch; it now asks with the current ones.
Everything else it reads was already current. Found by the reviewer, kept because the old answer was a stale
closure.

## The checks that read Canvas.tsx as text

About twenty do. `scripts/lib/canvas-source.cjs` gives them the component with each hook's body back in
place of its call, so they read what they always read, in the order it runs. A hook that
is not put back exactly once stops the check with an error, so none can pass on code it no longer sees. No
check was loosened. One that lists files by name has the new names.

## Which file has what

| Hook | Job |
|---|---|
| `useLateRefs`, `useCanvasRecords`, `useCanvasMirrors` | the workspace's record as state, and the refs listeners read it through |
| `useDisplayPanels`, `useSelection`, `useDormancy`, `useCanvasHistory` | what is on screen, selected, asleep, undoable |
| `useSpawnVerbs`, `useNewChat`, `useImportDoors`, `useInstantiateTemplate` | how something new arrives |
| `useWheelOwner`, `useKeyboardOwner`, `useDragVerbs`, `useLinkDoors` | who owns a gesture, and what it does |
| `useMainRequests`, `useSessionFeeds`, `usePersistLayout`, `useRoster` | what main sends and what is saved |
| `useShellFrame`, `useCenterPages`, `useColumnResize` | the shell around the canvas |
| `useAttentionFacts`, `useLinkSelection`, `useWorkSearch` | what waits, what a link says, search |
| `useFlowchart`, `useLiveShapes` | shapes and the panels they stand for |
