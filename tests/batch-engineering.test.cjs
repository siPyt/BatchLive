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
const engine = name => require('../src/renderer/src/engine/' + name + '.ts')
const { useBatch } = engine('batchStore')
const { useEm } = engine('emStore')
const { useLibrary } = engine('libraryStore')
const { useExecutive, defaultTransition } = engine('executive')
const { useCampaigns } = engine('campaignManager')
const { useHistorian } = engine('batchHistorian')
const { useVc } = engine('versionControl')
const { useSecurity } = engine('security')
const { useSystem } = engine('systemPreferences')
const { initializeSandbox, captureProject, restoreProject } = engine('sandboxSession')
const { ValveFaceplate } = require('../src/renderer/src/faceplates/ValveFaceplate.tsx')
const { useUi } = require('../src/renderer/src/ui/uiStore.ts')

const b = useBatch.getState()
const x = useExecutive.getState()
const em = useEm.getState()
const lib = useLibrary.getState()
const camp = useCampaigns.getState()
const hist = useHistorian.getState()
const vc = useVc.getState()
const done = r => { assert.equal(r.ok, true, r.error); return r.value }
const advance = n => { for (let i = 0; i < n; i++) useStore.getState().tick(0.1) }
const status = id => useExecutive.getState().batches.find(r => r.id === id)?.state

global.window = { alert: () => {}, confirm: () => true }
initializeSandbox()
test.beforeEach(() => {
  useSecurity.setState(useSecurity.getInitialState())
  useSystem.setState(useSystem.getInitialState())
  useStore.getState().newProject('pharma')
})

function buildUnit(withEquipment = false) {
  const cell = done(b.createProcessCell(done(b.newProcessCellClass('General')), 'FEED'))
  const cls = done(b.newUnitClass('General', 'FEED_TRAIN'))
  const phase = done(b.newPhaseClass('General', 'FILL_STEP'))
  done(b.assignPhaseClass(cls, phase))
  if (withEquipment) {
    const cat = done(em.newCategory(null))
    const emName = done(em.newClass(cat, 'FEED_EM', 'Command driven', 'EM_COMMAND'))
    done(em.addChild(emName, '2STAGE_VALVE'))
    done(b.addModuleBlock(cls, emName, 'Private', false))
  }
  const unit = done(b.createUnitModule(cls, cell))
  done(b.setUnitProps(unit, { workInProgress: false }))
  done(b.setUnitPhaseProps(unit, phase, { phaseType: 'Controller' }))
  done(b.assignUnit(unit, 'CTLR-01', true))
  done(b.downloadUnit(unit, true))
  return { unit, phase }
}

function buildOperation() {
  const { unit, phase } = buildUnit()
  done(x.setEnabled(true))
  done(x.assignArea('FEED'))
  const op = done(x.newRecipe('RUN_FEED'))
  done(x.setRecipeProps(op, { equipment: { mode: 'Unit', name: unit }, workInProgress: false }))
  const step = { name: 'FILL_STEP:1', phaseClass: phase, description: 'Fill' }
  done(x.editDraft(op, d => {
    d.steps.push(step)
    d.transitions.push({ name: 'T1', condition: defaultTransition(step) })
  }))
  done(x.saveRecipe(op))
  done(x.assignRecipe(op))
  done(x.downloadEquipment())
  done(x.downloadRecipe(op))
  done(x.startService())
  return op
}

test('instantiate, rename, assign and download a library module, then open its class in Studio', () => {
  const ai = done(lib.createClassFromTemplate('ANALOG', 'General'))
  const copy = done(lib.copyClass(ai, 'General', 'ANALOG_COPY'))
  assert.notEqual(useLibrary.getState().classes[copy].definition, useLibrary.getState().classes[ai].definition)
  done(lib.deleteClass(copy))
  const instance = done(lib.createInstance(ai, useStore.getState().areas[0]))
  const tag = done(lib.renameInstance(instance, 'TI_SAND'))
  assert.equal(useStore.getState().modules[instance], undefined)
  done(lib.setOverride(tag, 'AI1/HI_LIM', 78))
  done(lib.editDraft(ai, d => { d.blocks.AI1.params.LO_LIM.value = 7 }))
  done(lib.saveClass(ai))
  const instanceDef = engine('libraryStore').instanceDefinition(tag)
  assert.equal(instanceDef.blocks.AI1.params.LO_LIM.value, 7)
  assert.equal(instanceDef.blocks.AI1.params.HI_LIM.value, 78)
  assert.equal(lib.deleteClass(ai).ok, false)
  done(lib.assignModule(tag, 'CTLR-01'))
  assert.deepEqual(done(lib.downloadModule(tag)).downloaded, [tag])
  useUi.getState().openStudio(tag)
  assert.equal(useUi.getState().studioClass, ai)
  assert.equal(useUi.getState().studioInstance, tag)
})

test('download an EM with a two-stage child and respect CAS ownership from both command paths', () => {
  buildUnit(true)
  const tag = Object.keys(useEm.getState().instances)[0]
  assert.equal(done(em.setCommand(tag, 'Start')), 1)
  done(em.setCommand(tag, 'Stop'))
  const readParam = key => engine('emStore').emParamValue(useEm.getState().deployed[tag], useEm.getState().runtime[tag], key)
  assert.equal(readParam('A_TARGET'), 1)
  assert.equal(readParam('A_CMD_CHANGED'), true)
  done(em.restart(tag, 'A_RESTART'))
  assert.equal(readParam('A_CMD_CHANGED'), false)
  assert.equal(readParam('A_TARGET'), 1)
  done(em.restart(tag, 'A_RESTART_REQ'))
  assert.equal(readParam('A_CMD_CHANGED'), true)
  done(em.setAbortOnNew(tag, true))
  done(em.setCommand(tag, 'Stop'))
  assert.equal(readParam('A_TARGET'), 2)
  const valve = Object.keys(useEm.getState().cmInstances)[0]
  const read = () => useStore.getState().modules[valve]
  done(b.setTwoStage(valve, 'BULK'))
  assert.equal(read().bulk, true)
  done(b.setDeviceMode(valve, 'CAS'))
  assert.equal(b.setTwoStage(valve, 'CLOSE').ok, false)
  useStore.getState().closeValve(valve)
  assert.equal(read().commandedOpen, true)
  // React SSR reads the initial Zustand snapshots. Expose the simulated device at the CAS step.
  const initialPlant = useStore.getInitialState()
  const initialBatch = useBatch.getInitialState()
  const { modules } = initialPlant
  const { dc } = initialBatch
  initialPlant.modules = useStore.getState().modules
  initialBatch.dc = useBatch.getState().dc
  let html
  try {
    html = renderToStaticMarkup(React.createElement(ValveFaceplate, { tag: valve }))
  } finally {
    initialPlant.modules = modules
    initialBatch.dc = dc
  }
  assert.match(html, /<option value="CAS" selected="">CAS|<option selected="">CAS/)
  assert.match(html, /disabled=""[^>]*>Dribble/)
  done(b.setDeviceMode(valve, 'AUTO'))
  done(b.setTwoStage(valve, 'DRIBBLE'))
  assert.equal(read().bulk, false)
  done(b.setTwoStage(valve, 'CLOSE'))
  useStore.getState().toggleInterlock(valve)
  assert.equal(b.setTwoStage(valve, 'BULK').ok, false)
})

test('monitor a custom batch through hold, restart, completion, duplicate rejection and abort', () => {
  const op = buildOperation()
  done(hist.setEnabled(true))
  assert.equal(hist.connect().ok, false)
  done(hist.addInput('Batch Executive'))
  done(hist.addOutput('C:\\History', 100))
  done(x.downloadEquipment())
  done(hist.connect())
  done(hist.toggleService())
  done(x.addBatch(op, 'QA_RUN', null))
  assert.equal(x.addBatch(op, 'QA_RUN', null).ok, false)
  done(x.batchCommand('QA_RUN', 'START'))
  advance(1)
  assert.equal(status('QA_RUN'), 'RUNNING')
  done(x.batchCommand('QA_RUN', 'HOLD'))
  advance(8)
  assert.equal(status('QA_RUN'), 'HELD')
  done(x.batchCommand('QA_RUN', 'RESTART'))
  advance(80)
  assert.equal(status('QA_RUN'), 'COMPLETE')
  assert.ok(useHistorian.getState().batches.QA_RUN)
  done(x.addBatch(op, 'OTHER', null))
  done(x.batchCommand('OTHER', 'START'))
  advance(1)
  done(x.batchCommand('OTHER', 'ABORT'))
  advance(8)
  assert.equal(status('OTHER'), 'ABORTED')
  done(hist.addComment('QA_RUN', 'QA review'))
  assert.ok(done(hist.compare('QA_RUN', 'OTHER')).length)
  done(hist.createArchive('QA_HISTORY', 'C:\\Archive'))
  assert.equal(hist.archiveBatch('QA_RUN', 'QA_HISTORY').ok, false)
  done(x.removeBatch('QA_RUN'))
  advance(2)
  done(hist.archiveBatch('QA_RUN', 'QA_HISTORY'))
  assert.ok(useHistorian.getState().archives.QA_HISTORY.batches.QA_RUN)
})

test('campaign runs two lots automatically on one unit', () => {
  const op = buildOperation()
  done(camp.setProps({ enabled: true }))
  done(camp.toggleService())
  done(camp.createCampaign({ name: 'LOTS', nBatches: 2, maxActive: 1, recipe: op, formula: '', bindings: {} }))
  done(camp.setMode('LOTS', 'Auto Start'))
  advance(160)
  assert.deepEqual(useExecutive.getState().batches.map(v => v.state), ['COMPLETE', 'COMPLETE'])
})

test('version control requires a server reconnect before check-out and check-in', () => {
  const key = 'Recipe:' + buildOperation()
  done(vc.configure({ enabled: true, displays: true }))
  assert.equal(vc.checkOut(key).ok, false)
  assert.equal(useSystem.getState().connectServer(), null)
  done(vc.checkOut(key))
  assert.ok(vc.isCheckedOut(key))
  done(vc.checkIn(key, 'Approved'))
  assert.equal(vc.isCheckedOut(key), null)
  done(vc.setLabel(key, 'BASELINE', 'Initial operation'))
  done(vc.createSnapshot('INITIAL'))
  done(vc.setAuthorization(true, [{ name: 'Review', lock: '' }], false))
  assert.equal(vc.isAuthorized('RUN_FEED'), false)
  done(vc.sign('RUN_FEED', 'Review', true, 'Ready'))
  assert.equal(vc.isAuthorized('RUN_FEED'), true)
  done(vc.checkOut(key))
  done(vc.undoCheckOut(key))
})

test('checkpoint restores a running recipe paused and clears project data on New', () => {
  const op = buildOperation()
  done(x.addBatch(op, 'RUN1', null))
  done(x.batchCommand('RUN1', 'START'))
  advance(1)
  const saved = captureProject()
  assert.equal(saved.data.security, undefined)
  useStore.getState().newProject('blank')
  assert.deepEqual(useExecutive.getState().recipes, {})
  assert.deepEqual(useBatch.getState().units, {})
  assert.ok(useStore.getState().namedSets.configured.EM_COMMAND)
  const invalid = structuredClone(saved)
  invalid.data.batch.step = 'overwrite'
  assert.throws(() => restoreProject(invalid), /incompatible/)
  assert.equal(status('RUN1'), undefined)
  restoreProject(saved)
  assert.equal(useStore.getState().running, false)
  assert.equal(status('RUN1'), 'RUNNING')
  useStore.getState().setRunning(true)
  advance(100)
  assert.equal(status('RUN1'), 'COMPLETE')
  useStore.setState({ signaturePending: [{}] })
  assert.throws(() => captureProject(), /signatures/)
  useStore.setState({ signaturePending: [] })
  useSecurity.setState({ locked: true })
  assert.throws(() => restoreProject(saved), /Can Configure/)
})

test('state EM confirms its mode before requesting BULK and waits for physical feedback', () => {
  const cat = done(em.newCategory(null))
  const emName = done(em.newClass(cat, 'FEED_EM', 'State driven', 'EM_COMMAND'))
  const child = done(em.addChild(emName, '2STAGE_VALVE'))
  done(em.editDraft(emName, d => {
    d.items = [
      { name: 'POSITION', write: child + '/CAS_SP.CV', readback: child + '/PV_D.CV', sequence: 2 },
      { name: 'MODE', write: child + '/MODE.TARGET', readback: child + '/MODE.ACTUAL', sequence: 1 }
    ]
    d.states['1'] = { MODE: 'CAS', POSITION: 'BULK' }
    d.stateParams = { '1': { cfmMaxTime: 12, cfmMinTime: 1, enabled: true } }
  }))
  done(em.saveClass(emName))
  const cell = done(b.createProcessCell(done(b.newProcessCellClass('General')), 'FEED'))
  const cls = done(b.newUnitClass('General', 'LINE'))
  done(b.addModuleBlock(cls, emName, 'Private', false))
  const unit = done(b.createUnitModule(cls, cell))
  done(b.setUnitProps(unit, { workInProgress: false }))
  done(b.assignUnit(unit, 'CTLR-01', true))
  done(b.downloadUnit(unit, true))
  const tag = Object.keys(useEm.getState().instances)[0]
  const device = Object.keys(useEm.getState().cmInstances)[0]
  done(em.setCommand(tag, 1))
  const seq = () => engine('emStore').emParamValue(useEm.getState().deployed[tag], useEm.getState().runtime[tag], 'A_CUR_SEQ_NO')
  assert.equal(seq(), 1)
  assert.equal(useBatch.getState().dc[device].mode, 'CAS')
  done(b.setDeviceMode(device, 'AUTO'))
  done(em.restart(tag, 'A_RESTART_SEQ'))
  assert.equal(useBatch.getState().dc[device].mode, 'CAS')
  assert.equal(useStore.getState().modules[device].commandedOpen, false)
  advance(1)
  assert.equal(seq(), 2)
  assert.equal(useStore.getState().modules[device].bulk, true)
  advance(90)
  assert.equal(seq(), -1)
  assert.equal(useEm.getState().runtime[tag].pv, 1, useEm.getState().runtime[tag].error)
})

test('phase ownership gates manual start, idle reset and unloading', () => {
  const { unit, phase } = buildUnit()
  done(b.loadPhase(unit, phase))
  assert.equal(b.loadPhase(unit, phase).ok, false)
  assert.equal(done(b.toggleOwner(unit, phase)), 'BATCH')
  assert.equal(b.command(unit, phase, 'START').ok, false)
  done(b.toggleOwner(unit, phase))
  done(b.command(unit, phase, 'START'))
  assert.equal(b.unloadPhase(unit, phase).ok, false)
  advance(50)
  done(b.command(unit, phase, 'RESET'))
  advance(30)
  done(b.unloadPhase(unit, phase))
})

test('capacity of a shared resource holds a competing phase until release', () => {
  const { acquireBlock } = engine('arbitration')
  const deployed = { LINE: { participate: true, equipmentId: 1, maxOwners: 1, needed: ['VALVE'] },
    VALVE: { participate: true, equipmentId: 2, maxOwners: 1, needed: [] } }
  const owners = { 2: ['LINE_B/TRANSFER'] }
  assert.match(acquireBlock('LINE', 'LINE_A/FILL', deployed, owners), /VALVE.*LINE_B/)
  assert.equal(acquireBlock('LINE', 'LINE_B/TRANSFER', deployed, owners), null)
  owners[2] = []
  assert.equal(acquireBlock('LINE', 'LINE_A/FILL', deployed, owners), null)
})

test('a virtual PLC mapping must be downloaded and fresh for IO_IN to read good quality', () => {
  const { useVirtualIo, readVirtualInput } = engine('virtualIo')
  const io = useVirtualIo.getState()
  const ai = done(lib.createClassFromTemplate('ANALOG', 'General'))
  const tag = done(lib.createInstance(ai, useStore.getState().areas[0]))
  done(lib.assignModule(tag, 'CTLR-01'))
  done(lib.setOverride(tag, 'AI1/IO_IN', 'FEED/R1'))
  done(lib.downloadModule(tag))
  assert.ok(io.map('CTLR-01', 'FEED/R101', 'LEVEL[1]'))
  assert.equal(io.map('CTLR-01', 'FEED/R1', 'LEVEL[1]'), null)
  assert.equal(readVirtualInput('FEED/R1'), null)
  assert.equal(io.download('CTLR-01'), null)
  assert.equal(readVirtualInput('FEED/R1').bad, true)
  assert.equal(io.write('LEVEL[1]', 42, false), null)
  advance(3)
  assert.equal(useStore.getState().modules[tag].pvBad, false)
  assert.equal(useStore.getState().modules[tag].pv, 42)
  assert.equal(io.write('LEVEL[1]', 43, true), null)
  advance(3)
  assert.equal(useStore.getState().modules[tag].pvBad, true)
  io.remove('FEED/R1')
  assert.equal(readVirtualInput('FEED/R1').value, 43)
  assert.equal(io.download('CTLR-01'), null)
  assert.equal(readVirtualInput('FEED/R1'), null)
})

test('a query restart waits for a choice, warm preserves work and cold releases executive state', () => {
  const op = buildOperation()
  done(x.addBatch(op, 'PRESERVE', null))
  done(x.stopService())
  assert.equal(x.startService().ok, false)
  assert.equal(useExecutive.getState().service, 'STOPPED')
  done(x.startService('Warm Restart'))
  assert.equal(status('PRESERVE'), 'IDLE')
  done(x.stopService())
  done(x.startService('Cold Restart'))
  assert.equal(status('PRESERVE'), undefined)
  assert.deepEqual(useExecutive.getState().owners, {})
  assert.ok(useExecutive.getState().downloaded[op])
})

test('each dryer shows its own cycle and changes its chart links when a user edits references', () => {
  const { equipmentCharts } = require('../src/renderer/src/utils/equipmentCharts.ts')
  const { strategyMembers } = require('../src/renderer/src/utils/strategyMembers.ts')
  const s = useStore.getState()
  for (const i of [1, 2]) {
    const tag = 'EM-LYO-' + i
    const members = strategyMembers(s.modules, s.sfcs, {}).filter(m => m.parentEm === tag)
    const charts = equipmentCharts(tag, members, s.sfcs, {})
    assert.deepEqual(charts.map(c => c.name), ['LYO-CYCLE-' + i])
    const renamed = { ...charts[0], name: 'CUSTOM_CYCLE' }
    assert.equal(equipmentCharts(tag, members, { CUSTOM_CYCLE: renamed }, {})[0].name, 'CUSTOM_CYCLE')
    assert.deepEqual(equipmentCharts(tag, members, { CUSTOM_CYCLE: { ...renamed, steps: [] } }, {}), [])
  }
})
