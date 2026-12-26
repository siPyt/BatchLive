const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const ts = require('typescript')
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText, filename)
}

const engine = '../src/renderer/src/engine/'
const { buildInitialPlant } = require(engine + 'plant.ts')
const { makeBatch, makeDefaultPhases, commandBatch, advanceBatch, phaseError,
  batchCommandError, batchBusy } = require(engine + 'batch.ts')
const { resolveRecipe, defaultRecipe } = require(engine + 'recipes.ts')
const { parseSfcAssignment, parseSfcCondition, assignmentExpression } = require(engine + 'sfcExpressions.ts')
const { applyAction, evalCondition, sfcStepsError } = require(engine + 'sfc.ts')
const { evalLogicBoolean } = require(engine + 'sfcLogic.ts')
const { addStepAfter, setPrimaryRoute } = require(engine + 'sfcGraph.ts')
const { pidFaceplateModes } = require(engine + 'pidModes.ts')
const { collapseBanner, defaultPriorities } = require(engine + 'alarmPriorities.ts')
const { reconcileAlarm } = require(engine + 'simulate.ts')

function run(phases = makeDefaultPhases()) {
  const state = { ...buildInitialPlant(), phases, batch: makeBatch() }
  let now = 0
  const issue = cmd => {
    const recipe = cmd === 'START' ? resolveRecipe(defaultRecipe(), phases).resolved : undefined
    state.batch = commandBatch(state.batch, cmd, now, phases, recipe)
    return state.batch
  }
  const scan = (dt = 1) => {
    now += dt * 1000
    Object.assign(state, advanceBatch(state, dt, now))
    return state.batch
  }
  issue('START')
  return { state, issue, scan }
}

test('Hold runs its own steps, freezes the run clock and resumes the saved recipe', () => {
  const phases = makeDefaultPhases()
  phases.CHARGE.recovery.HOLDING[0].transition = { kind: 'timer', seconds: 2 }
  const { state, issue, scan } = run(phases)
  phases.CHARGE.recovery.HOLDING[0].transition.seconds = 999
  const first = scan(3)
  assert.equal(state.modules['P-101'].commanded, true)
  assert.equal(issue('HOLD').status, 'HOLDING')
  assert.equal(first.phase.state, 'RUNNING')
  assert.equal(scan().phase.recovery.elapsed, 1)
  assert.equal(state.modules['P-101'].commanded, false)
  assert.equal(scan().status, 'HELD')
  assert.equal(scan(10).phase.elapsed, 3)
  assert.equal(state.batch.phase.stateTime, 10)
  assert.equal(issue('START').status, 'HELD')
  assert.equal(issue('RESTART').status, 'RESTARTING')
  assert.equal(scan().status, 'RUNNING')
  assert.equal(scan().phase.elapsed, 4)
  assert.equal(state.modules['P-101'].commanded, true)
})

test('A device fault latches on the active phase. Restart rechecks the cause', () => {
  const phases = makeDefaultPhases()
  phases.CHARGE.restartFromStart = true
  const { state, issue, scan } = run(phases)
  scan(4)
  state.modules['P-101'].fault = true
  assert.equal(scan().status, 'HOLDING')
  assert.match(scan().phase.failure, /P-101/)
  assert.match(batchCommandError(state.batch, 'RESTART'), /Clear/)
  assert.equal(issue('RESTART').status, 'HELD')
  issue('CLEAR_FAILURES')
  issue('RESTART')
  assert.equal(scan().status, 'HOLDING')
  scan()
  state.modules['P-101'].fault = false
  issue('CLEAR_FAILURES')
  issue('RESTART')
  assert.equal(scan().phase.elapsed, 0)
  assert.equal(scan().phase.state, 'RUNNING')
})

test('Stop and abort can interrupt recovery. Only terminal batches can reset', () => {
  const { state, issue, scan } = run()
  assert.equal(issue('RESET').status, 'RUNNING')
  assert.equal(issue('HOLD').status, 'HOLDING')
  assert.equal(issue('STOP').status, 'STOPPING')
  assert.equal(batchBusy(state.batch.status), true)
  assert.equal(issue('ABORT').status, 'ABORTING')
  assert.equal(issue('STOP').status, 'ABORTING')
  assert.equal(scan().status, 'ABORTED')
  assert.equal(issue('RESET').phase, null)
  assert.equal(state.batch.phaseDefs, undefined)
  issue('START')
  issue('STOP')
  assert.equal(scan().status, 'STOPPED')
  assert.equal(batchBusy(state.batch.status), false)
  const phase = state.phases.CHARGE
  phase.recovery.STOPPING[0].actions[0].tag = 'MISSING'
  assert.match(phaseError(phase, state.modules), /STOP_LOGIC.*MISSING/)
})

test('Device SP_D and named states keep commands and quality-qualified feedback separate', () => {
  const plant = buildInitialPlant()
  const motor = plant.modules['P-101']
  const context = { name: 'TEST', parameters: {}, sets: {
    motor: { entries: [{ name: 'START', value: 1 }, { name: 'MAYBE', value: 2 }] }
  } }
  const parse = name => parseSfcAssignment("'^/P-101/DC1/SP_D.CV' := 'motor:" + name + "'", plant.modules, context)
  assert.ok(parse('start').error)
  assert.ok(parse('MAYBE').error)
  const action = parse('START').value
  assert.match(assignmentExpression(action), /SP_D/)
  applyAction(motor, action)
  motor.running = false
  const condition = parseSfcCondition("'P-101/DC1/PV_D.CV' = 'motor:START'", plant.modules, context)
  assert.equal(evalCondition(condition.value, plant, 0), false)
  assert.ok(evalLogicBoolean("'P-101/DC1/SP_D.CV' = 'motor:START' AND 'P-101/DC1/PV_D.CV' = 0", plant, 0, context))
  motor.ioInputBad = true
  assert.equal(evalLogicBoolean("'P-101/DC1/PV_D.CV' = 0", plant, 0), false)
})

test('AO parameter commands update only configured inputs and use the CAS block limits', () => {
  const plant = buildInitialPlant()
  const ao = plant.modules.TEST = { tag: 'TEST', type: 'AO', mode: 'CAS', pvMin: 0, pvMax: 100,
    spLow: 0, spHigh: 80, casParameter: 'IN', parameters: { IN: { type: 'FLOAT', value: 0 } } }
  const action = parseSfcAssignment("'^/TEST/IN.CV' := 95", plant.modules).value
  assert.deepEqual(parseSfcAssignment(assignmentExpression(action), plant.modules).value, action)
  const step = { id: 'a', name: 'A', actions: [action], transition: { kind: 'always' } }
  assert.equal(sfcStepsError([step], plant.modules), null)
  applyAction(ao, action)
  assert.equal(ao.out, 80)
  assert.equal(evalLogicBoolean("'TEST/IN.CV' >= 95", plant, 0), true)
  assert.ok(parseSfcAssignment("'TEST/UNKNOWN.CV' := 1", plant.modules).error)
  const steps = setPrimaryRoute([step], 'a', null).steps
  assert.equal(addStepAfter(steps, 'a', 'NEXT').steps.at(-1).nextStep, null)
})

test('PID faceplate follows permitted modes and explicit remote configuration', () => {
  assert.deepEqual(pidFaceplateModes(buildInitialPlant().modules['FIC-101']),
    ['MAN', 'AUTO', 'CAS', 'RCAS', 'ROUT', 'OOS'])
  const pid = { mode: 'AUTO' }
  assert.deepEqual(pidFaceplateModes(pid), ['MAN', 'AUTO', 'CAS', 'OOS'])
  pid.permittedModes = ['AUTO', 'RCAS']
  assert.deepEqual(pidFaceplateModes(pid), ['AUTO', 'RCAS'])
})

test('A fresh alarm wins a collapsed tile and changes of priority preserve acknowledgement', () => {
  const priorities = defaultPriorities()
  priorities.WARNING.bannerShows = 'MODULE'
  const alarms = []
  const raise = (type, rank) => reconcileAlarm(alarms, 'P-101', 'Pump',
    { type, label: type, priority: 'WARNING', rank }, true, 1, '', 1000)
  raise('HI', 14)
  alarms[0].acknowledged = true
  raise('HI', 13)
  assert.equal(alarms[0].rank, 13)
  assert.equal(alarms[0].acknowledged, true)
  raise('LO', 8)
  const tile = () => collapseBanner(alarms, a => a.rank, () => undefined, priorities)[0].type
  assert.equal(tile(), 'LO')
  alarms[1].active = false
  assert.equal(tile(), 'LO')
  alarms[1].acknowledged = true
  assert.equal(tile(), 'HI')
})
