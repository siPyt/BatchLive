const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const ts = require('typescript')
for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => {
    module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX }
    }).outputText, filename)
  }
}
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { useStore } = require('../src/renderer/src/engine/store.ts')
const { ExplorerDisplay, NewControlModuleDialog } = require('../src/renderer/src/displays/ExplorerDisplay.tsx')
const { useUi } = require('../src/renderer/src/ui/uiStore.ts')
const { useWindows } = require('../src/renderer/src/ui/windowStore.ts')
const { ControlStudioDisplay } = require('../src/renderer/src/displays/ControlStudioDisplay.tsx')
const { SfcDisplay } = require('../src/renderer/src/displays/SfcDisplay.tsx')
const { ModuleDownloadDialog } = require('../src/renderer/src/components/ModuleLifecycleControls.tsx')
const { PhysicalNetworkDisplay } = require('../src/renderer/src/displays/PhysicalNetworkDisplay.tsx')

test('Explorer opens on BatchLive containers and leaves the site database intact', () => {
  const before = useStore.getState()
  const html = renderToStaticMarkup(React.createElement(ExplorerDisplay))
  assert.match(html, /Exploring DeltaV/)
  assert.match(html, /role="tree" aria-label="All Containers"/)
  assert.match(html, /Contents of &#x27;BatchLive&#x27;/)
  assert.match(html, /FunctionBlockTemplates/)
  assert.match(html, /System Configuration/)
  assert.match(html, /Control Strategies/)
  for (const area of before.areas) assert.ok(html.includes('data-node="area:' + area + '"'))
  assert.doesNotMatch(html, /DV_School|ED_CENTER_BATCH|BatchLiveTrainer/)
  assert.equal(useStore.getState(), before)
})

test('Explorer and Studio preserve their underlying site picture across window operations', () => {
  const before = useUi.getState()
  const priorWindows = useWindows.getState()
  try {
    const ui = useUi.getState()
    ui.navigate('reactor')
    ui.navigate('explorer')
    const w = useWindows.getState()
    assert.equal(w.base, 'reactor')
    assert.ok(w.wins.explorer.open)
    w.setRect('explorer', { x: 8, y: 10, w: 700, h: 500 })
    ui.openStudio('FIC-101')
    assert.ok(useWindows.getState().wins.studio.open)
    w.minimize('studio')
    assert.equal(useUi.getState().display, 'explorer')
    w.toggleMaximize('explorer')
    assert.equal(useWindows.getState().wins.explorer.rect.w, 700)
    w.close('explorer')
    assert.equal(useUi.getState().display, 'reactor')
    ui.navigate('studio')
    ui.navigate('batch')
    assert.equal(useWindows.getState().base, 'batch')
    assert.ok(useWindows.getState().wins.studio.minimized)
    ui.resetToOverview()
    assert.equal(useWindows.getState().wins.studio.open, false)
  } finally {
    useUi.setState(before, true)
    useWindows.setState(priorWindows, true)
  }
})

// Zustand normally reads its initial snapshot during server rendering. These cases
// render after navigation, so read the active snapshot as the browser does.
function renderActiveStudio(t) {
  t.mock.method(React, 'useSyncExternalStore', (_subscribe, snapshot) => snapshot())
  return () => renderToStaticMarkup(React.createElement(ControlStudioDisplay))
}

test('Equipment Studio shows the assigned site modules, and Back Out preserves the chosen child', t => {
  const before = useUi.getState()
  const windows = useWindows.getState()
  const state = useStore.getState()
  const render = renderActiveStudio(t)
  try {
    for (const m of Object.values(state.modules)) {
      if (m.equipmentModule) assert.equal(state.equipment[m.equipmentModule]?.area, m.area, m.tag)
    }
    for (const em of Object.values(state.equipment)) {
      before.openStudio(em.tag, 'equipment')
      const html = render()
      assert.ok(html.includes(em.tag + ' — Control Studio'))
      const actual = [...html.matchAll(/data-member="mod:([^"]+)"/g)].map(m => m[1]).sort()
      const expected = Object.values(state.modules).filter(m => m.equipmentModule === em.tag).map(m => m.tag).sort()
      assert.deepEqual(actual, expected, em.tag)
    }
    before.openStudio('EM-FEED-SUPPLY', 'equipment', 'mod:P-101')
    assert.match(render(), /<tr class="sel"[^>]*data-member="mod:P-101"/)
    before.openStudio('P-101')
    assert.match(render(), /P-101 — Control Studio/)
    assert.doesNotMatch(render(), /data-member=/)
    before.focusExplorer('P-101')
    assert.equal(useUi.getState().explorerTarget, 'mod:P-101')
    before.focusExplorer('EM-FEED-SUPPLY', 'equipment')
    assert.equal(useUi.getState().explorerTarget, 'em:EM-FEED-SUPPLY')
    assert.equal(useStore.getState(), state)
  } finally {
    useUi.setState(before, true)
    useWindows.setState(windows, true)
  }
})

test('empty equipment and draft chart membership are independent of a matching CM tag', t => {
  const before = useUi.getState()
  const windows = useWindows.getState()
  const state = useStore.getState()
  const render = renderActiveStudio(t)
  try {
    const tag = 'FIC-101'
    useStore.setState({ equipment: { ...state.equipment, [tag]: { tag, area: 'FEED', description: 'Empty' } } })
    before.openStudio(tag, 'equipment')
    assert.match(render(), /No modules assigned/)
    const chart = Object.values(state.sfcs)[0]
    useStore.setState({ sfcLifecycle: { ...state.sfcLifecycle, [chart.name]: {
      draft: { ...chart, area: 'FEED', equipmentModule: tag }
    } } })
    const html = render()
    assert.ok(html.includes('data-member="sfc:' + chart.name + '"'))
    assert.match(html, />Open SFC</)
    assert.doesNotMatch(html, /data-member="mod:/)
    before.openStudio(tag)
    assert.equal(useUi.getState().studioKind, 'control')
    assert.match(render(), /FIC-101 diagram and logic explanation/)
  } finally {
    useStore.setState(state, true)
    useUi.setState(before, true)
    useWindows.setState(windows, true)
  }
})

test('Explorer routes to an exact recipe or controller without selecting a different batch recipe', () => {
  const before = useUi.getState()
  const windows = useWindows.getState()
  const state = useStore.getState()
  try {
    const copy = { ...state.recipes[state.activeRecipe], name: 'QA_COPY' }
    useStore.setState({ recipes: { ...state.recipes, [copy.name]: copy } })
    before.navigate('explorer')
    before.openRecipe('UNKNOWN')
    before.locateController('UNKNOWN')
    assert.equal(useUi.getState().display, 'explorer')
    before.openRecipe(copy.name)
    assert.equal(useUi.getState().display, 'batch')
    assert.equal(useUi.getState().recipeTarget, copy.name)
    assert.equal(useStore.getState().activeRecipe, state.activeRecipe)
    before.locateController('CTLR-01')
    assert.equal(useUi.getState().display, 'hardware')
    assert.equal(useUi.getState().controllerTarget, 'CTLR-01')
    before.resetToOverview()
    assert.equal(useUi.getState().recipeTarget, null)
    assert.equal(useUi.getState().controllerTarget, null)
  } finally {
    useStore.setState(state, true)
    useUi.setState(before, true)
    useWindows.setState(windows, true)
  }
})

test('shared Studio New dialog retains FBD default, SFC choice, metadata and explicit Create/Cancel without creating on render', () => {
  const before = useStore.getState()
  const markup = renderToStaticMarkup(React.createElement(NewControlModuleDialog, {
    initialArea: 'FEED', onClose: () => {}
  }))
  assert.match(markup, /aria-label="New Control Module"/)
  assert.match(markup, /<option value="FBD" selected="">Function Block Diagram/)
  assert.match(markup, /<option value="SFC">Sequential Function Chart/)
  assert.match(markup, /aria-label="New module description"/)
  assert.match(markup, /aria-label="New module Equipment Module"/)
  assert.match(markup, /<option selected="">FEED<\/option>/)
  assert.match(markup, />Create<\/button>/)
  assert.match(markup, />Cancel<\/button>/)
  assert.equal(useStore.getState(), before)
})

test('an empty Studio and SFC editor both expose New without replacing existing sample-chart creation', () => {
  const studio = renderToStaticMarkup(React.createElement(ControlStudioDisplay))
  assert.match(studio, />New\.\.\.<\/button>/)
  const sfc = renderToStaticMarkup(React.createElement(SfcDisplay))
  assert.match(sfc, />New Control Module\.\.\.<\/button>/)
  assert.match(sfc, /placeholder="New SFC name"/)
  assert.match(sfc, />Create<\/button>/)
})

test('AO download dialog requires verification and exposes truthful scope, pending stages and Cancel without transferring on render', () => {
  const before = useStore.getState()
  const markup = renderToStaticMarkup(React.createElement(ModuleDownloadDialog, {
    tag: 'UNSAVED-AO', onClose: () => {}
  }))
  assert.match(markup, /aria-label="AO download stages"/)
  assert.match(markup, /Pending verification/)
  assert.match(markup, /Atomic module transfer: Not started/)
  assert.match(markup, /no native disk log file/)
  assert.match(markup, /Fieldbus dependency checks: not applicable/)
  assert.match(markup, /Save a valid offline draft/)
  assert.match(markup, />Verify Configuration<\/button>/)
  assert.match(markup, /disabled="">Confirm Download<\/button>/)
  assert.match(markup, />Cancel Download<\/button>/)
  assert.equal(useStore.getState(), before)
})

test('Physical Network offers explicit managed-AO Full scope separately from restart memory without changing state on render', () => {
  const before = useStore.getState()
  const markup = renderToStaticMarkup(React.createElement(PhysicalNetworkDisplay))
  assert.match(markup, />Full Download Managed AOs<\/button>/)
  assert.match(markup, />Full Download Managed AO\/PID<\/button>/)
  assert.match(markup, />Full Download Managed Modules<\/button>/)
  assert.match(markup, />Re-send Last Good Managed AOs<\/button>/)
  assert.match(markup, />Update AO Cold Restart Memory<\/button>/)
  assert.equal(useStore.getState(), before)
})
