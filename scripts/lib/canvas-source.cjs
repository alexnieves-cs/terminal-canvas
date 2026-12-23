// M1020. Canvas.tsx as ONE text again, for a check that reads it as text.
//
// The component is split across hooks that were each lifted VERBATIM from one
// contiguous run and are called at exactly the position they left. This reads
// Canvas.tsx and puts each hook's body back in place of its call, so a check that says
// "the canvas does X", or slices from one line to another, reads what it
// always read, in the order it runs.
//
// A hook's text counts only while Canvas still CALLS it: delete the call and
// its body leaves this text, so a check cannot pass on code nothing runs. And
// every hook of this folder that Canvas calls is either put back exactly once or
// named in NOT_PUT_BACK; anything else throws, because a body that is quietly
// missing turns a "must not contain" check green for no reason.
const { readFileSync, existsSync, readdirSync } = require('node:fs')
const { join } = require('node:path')

const DIR = join(__dirname, '../../src/renderer/canvas')

/* The older splits (M503, M507) and the hooks that were never part of Canvas.
   The checks that need one read its file by name. A new hook lifted out of
   Canvas does not belong here: give it the header the others have. */
const NOT_PUT_BACK = new Set([
  'useAnnotations', 'useAttentionModels', 'useBoardVerbs', 'useCamera', 'useCanvasClipboard', 'useCanvasContextMenu', 'useCanvasPointer', 'useCanvasTestHooks',
  'useChatSwapVerbs', 'useCreationVerbs', 'useDiagnostics', 'useDropVerbs', 'useForkVerb', 'useHandoff', 'useHistoryVerbs', 'useLateRefs',
  'useMainRows', 'useNavigatorModels', 'useObjectVerbs', 'usePaletteActions', 'usePanelGestures', 'usePreviewVerbs', 'useRestartVerbs',
  'useReviewVerbs', 'useRunRows', 'useRunningSessions', 'useRuns', 'useShellReads', 'useShellSettings', 'useShellTail', 'useSkillsPane',
  'useSnapAndAgentLinks', 'useSpaceHeld', 'useTaskLens', 'useTestDoors', 'useTiering', 'useViewport', 'useWorkflowVerbs', 'useWorkspaceVerbs'
])

/** The hook's own body: between its deps destructure and the return that hands
    the results back. */
function bodyOf(name) {
  const file = ['.ts', '.tsx'].map((ext) => join(DIR, name + ext)).find(existsSync)
  if (file === undefined) return null
  const text = readFileSync(file, 'utf8')
  if (NOT_PUT_BACK.has(name)) return null
  if (!/\(M1\d{3}\), with one destructured Deps object/.test(text)) throw new Error(`canvas-source: ${name} is neither put back nor named as one that is not`)
  const head = text.slice(0, text.indexOf(`export interface `))
  const from = text.indexOf('\n  } = deps\n')
  if (from === -1) throw new Error(`canvas-source: ${name} does not destructure deps`)
  const end = text.lastIndexOf('\n}')
  const ret = text.lastIndexOf('\n  return {')
  // The imports go too: a check that asks what the canvas imports means these.
  return { imports: head, body: text.slice(from + '\n  } = deps\n'.length, ret > from ? ret : end) }
}

function canvasSource() {
  const canvas = readFileSync(join(DIR, 'Canvas.tsx'), 'utf8')
  const imports = []
  const put = []
  // A call on one line ends at its own `})`; the lazy form would run on to the next call's.
  const inlined = canvas.replace(/^ {2}(?:const \{[^}]*\} = )?(use[A-Z]\w*)\(\{(?:[^\n]*\}\);?[ \t]*(?:\/\/[^\n]*)?$|[\s\S]*?^ {2}\}\);?[ \t]*(?:\/\/[^\n]*)?$)/gm, (call, name) => {
    const own = bodyOf(name)
    if (own === null) return call
    imports.push(own.imports)
    put.push(name)
    return own.body
  })
  // Asked of the calls and not of the match above, so a call that match misses is not missed twice.
  const called = [...canvas.matchAll(/(?:^ {2}|= )(use[A-Z]\w*)(?:<[^\n]*?>)?\(/gm)].map((m) => m[1])
    .filter((name) => existsSync(join(DIR, `${name}.ts`)) || existsSync(join(DIR, `${name}.tsx`)))
  // And of the files, so a lifted hook Canvas no longer calls is not left out in silence.
  const lifted = readdirSync(DIR).filter((f) => /^use.*\.tsx?$/.test(f) && /\(M1\d{3}\), with one destructured Deps object/.test(readFileSync(join(DIR, f), 'utf8'))).map((f) => f.replace(/\.tsx?$/, ''))
  const wrong = [...new Set([...called, ...lifted])].filter((name) => !NOT_PUT_BACK.has(name) && put.filter((p) => p === name).length !== 1)
  if (put.length === 0 || wrong.length > 0) throw new Error(`canvas-source: not put back exactly once: ${wrong.join(', ') || 'no lifted hook found'}`)
  return imports.join('\n') + inlined
}

module.exports = { canvasSource }
