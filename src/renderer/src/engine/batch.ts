import type { PlantState, AnyModule } from './types'
import { advanceSfcs, sfcStepsError, type SfcAction, type SfcDef, type SfcStep } from './sfc'

// ---------------------------------------------------------------------------
// DeltaV Batch (ISA-88) layer.
// Physical:  Process Cell > Unit > Phase.
// Procedural: Procedure > Operation > Phase (simplified to one operation here).
// Phase logic is a sequential function chart (steps + transitions) per phase —
// reuses the same SfcStep/SfcAction/SfcCondition engine as Control Studio SFCs,
// since a DeltaV Phase Class Module's logic IS an SFC.
// ---------------------------------------------------------------------------

export type PhaseState =
  | 'IDLE'
  | 'RUNNING'
  | 'HOLDING'
  | 'HELD'
  | 'RESTARTING'
  | 'STOPPING'
  | 'STOPPED'
  | 'ABORTING'
  | 'ABORTED'
  | 'COMPLETE'

export type BatchStatus = 'READY' | Exclude<PhaseState, 'IDLE'>

export type BatchCommand = 'START' | 'HOLD' | 'RESTART' | 'STOP' | 'ABORT' | 'RESET' | 'CLEAR_FAILURES'

// BatchLiveTrainer batchConfig.ts uses IDLE where the site's operator screen uses READY.
const COMMANDS_FOR: Record<BatchStatus, BatchCommand[]> = {
  READY: ['START'], RUNNING: ['HOLD', 'STOP', 'ABORT'], HOLDING: ['STOP', 'ABORT'],
  HELD: ['RESTART', 'STOP', 'ABORT'], RESTARTING: ['HOLD', 'STOP', 'ABORT'],
  STOPPING: ['ABORT'], ABORTING: [], COMPLETE: ['RESET'], STOPPED: ['RESET'], ABORTED: ['RESET']
}

const DONE_STATE = {
  HOLDING: 'HELD', RESTARTING: 'RUNNING', STOPPING: 'STOPPED', ABORTING: 'ABORTED'
} as const

export type RecoveryState = keyof typeof DONE_STATE
export const PHASE_LOGIC = {
  RUNNING: 'RUN_LOGIC', HOLDING: 'HOLD_LOGIC', RESTARTING: 'RESTART_LOGIC',
  STOPPING: 'STOP_LOGIC', ABORTING: 'ABORT_LOGIC'
} as const

export function batchBusy(status: BatchStatus): boolean {
  return status !== 'READY' && !COMMANDS_FOR[status].includes('RESET')
}

export interface PhaseDef {
  name: string
  description: string
  unit: string
  /** Phase logic, editable in the Batch Operator "Phase Logic" panel. */
  steps: SfcStep[]
  recovery?: Partial<Record<RecoveryState, SfcStep[]>>
  restartFromStart?: boolean
}

export interface BatchEvent {
  t: number
  text: string
}

export interface BatchPhaseRuntime extends Pick<SfcDef, 'actionStates' | 'activeSteps' | 'joinArrivals'> {
  name: string
  description: string
  state: Exclude<PhaseState, 'IDLE'>
  stateTime: number
  failure?: string
  /** Separate SFC so Hold and Restart never overwrite the saved RUN_LOGIC position. */
  recovery?: SfcDef
  step: number
  stepName: string
  elapsed: number
}

export interface BatchRuntime {
  id: string
  recipe: string
  unit: string
  status: BatchStatus
  opIndex: number
  phase: BatchPhaseRuntime | null
  log: BatchEvent[]
  /** Recipe snapshot taken at START (DV09-074): the ordered phases, their formula-applied logic and the recipe version. */
  procedure?: string[]
  phaseDefs?: Record<string, PhaseDef>
  recipeVersion?: number
}

// --- Reactor batch recipe --------------------------------------------------
// Uses the existing reactor plant: feed system charges TK-201, steam heats it,
// a soak holds temperature, then the product pump discharges it.

export const PROCEDURE: string[] = ['CHARGE', 'HEAT', 'REACT', 'DISCHARGE']
export const RECIPE_NAME = 'REACT_A'
export const BATCH_UNIT = 'REACTOR'

/** Editable exit actions for the sample reactor only. An empty sequence writes nothing. */
function reactorRecovery(name: string, actions: SfcAction[]): PhaseDef['recovery'] {
  const sequence = (id: string): SfcStep[] => [{
    id, name, actions: actions.map(a => ({ ...a })), transition: { kind: 'always' }
  }]
  return { HOLDING: sequence('hold'), STOPPING: sequence('stop'), ABORTING: sequence('abort') }
}

/** Fresh copy of the default phase logic — call once per plant/store instance. */
export function makeDefaultPhases(): Record<string, PhaseDef> {
  const heatOff: SfcAction[] = [
    { kind: 'mode', tag: 'TIC-201', mode: 'MAN' }, { kind: 'out', tag: 'TIC-201', value: 0 }
  ]
  return {
    CHARGE: {
      name: 'CHARGE',
      description: 'Charge reactor from feed system',
      recovery: reactorRecovery('STOP_FEED', [
        { kind: 'motor', tag: 'P-101', run: false }, { kind: 'valve', tag: 'XV-101', open: false }
      ]),
      unit: BATCH_UNIT,
      steps: [
        {
          id: 'charge-1',
          name: 'OPEN_FEED',
          actions: [
            { kind: 'do', tag: 'HS-201', on: true },
            { kind: 'motor', tag: 'P-201', run: false },
            { kind: 'valve', tag: 'XV-101', open: true },
            { kind: 'motor', tag: 'P-101', run: true }
          ],
          transition: { kind: 'pv', tag: 'LIC-201', op: '>=', value: 80 }
        }
      ]
    },
    HEAT: {
      name: 'HEAT',
      description: 'Heat reactor to reaction temperature',
      recovery: reactorRecovery('HEAT_OFF', heatOff),
      unit: BATCH_UNIT,
      steps: [
        {
          id: 'heat-1',
          name: 'STOP_FEED',
          actions: [
            { kind: 'motor', tag: 'P-101', run: false },
            { kind: 'valve', tag: 'XV-101', open: false },
            { kind: 'do', tag: 'HS-201', on: true },
            { kind: 'mode', tag: 'TIC-201', mode: 'AUTO' },
            { kind: 'sp', tag: 'TIC-201', value: 92 }
          ],
          transition: { kind: 'pv', tag: 'TIC-201', op: '>=', value: 90 }
        }
      ]
    },
    REACT: {
      name: 'REACT',
      description: 'Hold at reaction temperature (soak)',
      recovery: reactorRecovery('HEAT_OFF', heatOff),
      unit: BATCH_UNIT,
      steps: [
        {
          id: 'react-1',
          name: 'SOAK',
          actions: [
            { kind: 'mode', tag: 'TIC-201', mode: 'AUTO' },
            { kind: 'sp', tag: 'TIC-201', value: 92 },
            { kind: 'do', tag: 'HS-201', on: true }
          ],
          transition: { kind: 'timer', seconds: 30 }
        }
      ]
    },
    DISCHARGE: {
      name: 'DISCHARGE',
      description: 'Discharge reactor to product header',
      recovery: reactorRecovery('STOP_DISCHARGE', [{ kind: 'motor', tag: 'P-201', run: false }]),
      unit: BATCH_UNIT,
      steps: [
        {
          id: 'discharge-1',
          name: 'PUMP_OUT',
          actions: [
            { kind: 'mode', tag: 'TIC-201', mode: 'MAN' },
            { kind: 'out', tag: 'TIC-201', value: 0 },
            { kind: 'mode', tag: 'LIC-201', mode: 'MAN' },
            { kind: 'out', tag: 'LIC-201', value: 100 },
            { kind: 'motor', tag: 'P-201', run: true },
            { kind: 'do', tag: 'HS-201', on: false }
          ],
          transition: { kind: 'pv', tag: 'LIC-201', op: '<=', value: 10 }
        }
      ]
    }
  }
}


export function makeBatch(): BatchRuntime {
  return {
    id: 'B-0001',
    recipe: RECIPE_NAME,
    unit: BATCH_UNIT,
    status: 'READY',
    opIndex: 0,
    phase: null,
    log: []
  }
}

function newPhaseRuntime(phases: Record<string, PhaseDef>, name: string): BatchPhaseRuntime {
  const def = phases[name]
  return {
    name,
    description: def.description,
    state: 'RUNNING',
    stateTime: 0,
    step: 0,
    stepName: def.steps[0].name,
    elapsed: 0
  }
}

function log(b: BatchRuntime, now: number, text: string): void {
  b.log = [{ t: now, text }, ...b.log].slice(0, 50)
}

/** Validate the configured state sequences before issuing any phase writes. */
export function phaseError(def: PhaseDef, modules: PlantState['modules']): string | null {
  if (!def.steps.length) return `Phase ${def.name} requires steps`
  const runError = sfcStepsError(def.steps, modules)
  if (runError) return runError
  for (const state of Object.keys(DONE_STATE) as RecoveryState[]) {
    const steps = def.recovery?.[state]
    const error = steps?.length && sfcStepsError(steps, modules)
    if (error) return `${def.name} ${PHASE_LOGIC[state]}: ${error}`
  }
  return null
}

export function batchCommandError(batch: BatchRuntime, cmd: BatchCommand): string | null {
  if (cmd === 'CLEAR_FAILURES') return batch.phase?.failure ? null : 'No phase failure to clear'
  if (!COMMANDS_FOR[batch.status].includes(cmd)) return `${cmd} is unavailable in ${batch.status}`
  if (cmd === 'RESTART' && batch.phase?.failure) return 'Clear the phase failure before restarting'
  return null
}

function enterRecovery(phase: BatchPhaseRuntime, state: RecoveryState, def: PhaseDef): void {
  phase.state = state
  phase.stateTime = 0
  phase.recovery = {
    name: PHASE_LOGIC[state], area: def.unit, steps: def.recovery?.[state] ?? [],
    status: 'RUNNING', active: 0, elapsed: 0
  }
}

const RECOVERY_COMMAND = {
  HOLD: 'HOLDING', RESTART: 'RESTARTING', STOP: 'STOPPING', ABORT: 'ABORTING'
} as const

export function commandBatch(
  prev: BatchRuntime,
  cmd: BatchCommand,
  now: number,
  phases: Record<string, PhaseDef>,
  resolved?: { procedure: string[]; phases: Record<string, PhaseDef>; version: number }
): BatchRuntime {
  if (batchCommandError(prev, cmd)) return prev
  const b = { ...prev }
  if (cmd === 'START') {
    b.status = 'RUNNING'
    b.opIndex = 0
    b.procedure = resolved ? [...resolved.procedure] : undefined
    b.phaseDefs = resolved && structuredClone(resolved.phases)
    b.recipeVersion = resolved?.version
    b.phase = newPhaseRuntime(b.phaseDefs ?? phases, (b.procedure ?? PROCEDURE)[0])
    log(b, now, `Batch ${b.id} started · recipe ${b.recipe}${resolved ? ' v' + resolved.version : ''}`)
  } else if (cmd === 'RESET') {
    b.status = 'READY'
    b.opIndex = 0
    b.phase = null
    delete b.procedure
    delete b.phaseDefs
    delete b.recipeVersion
    log(b, now, 'Batch reset to READY')
  } else if (b.phase) {
    b.phase = { ...b.phase }
    if (cmd === 'CLEAR_FAILURES') {
      delete b.phase.failure
      log(b, now, `Phase ${b.phase.name} failures cleared`)
    } else {
      b.status = RECOVERY_COMMAND[cmd]
      enterRecovery(b.phase, b.status, (b.phaseDefs ?? phases)[b.phase.name])
      log(b, now, `Phase ${b.phase.name} ${b.status}`)
    }
  }
  return b
}

/** Monitor only the equipment used by active run steps, including parallel branches. */
function equipmentFailure(phase: BatchPhaseRuntime, def: PhaseDef, modules: PlantState['modules']): string | undefined {
  const active = phase.activeSteps
  const steps = active ? def.steps.filter(step => Object.hasOwn(active, step.id)) : [def.steps[phase.step]]
  for (const step of steps) {
    const tags = step.actions.map(a => a.tag)
    if ('tag' in step.transition) tags.push(step.transition.tag)
    for (const tag of new Set(tags)) {
      const m = modules[tag]
      if (!m) return `${tag} is missing`
      if ('downloaded' in m && m.downloaded === false) return `${tag} is not downloaded`
      if (m.type === 'MOTOR' || m.type === 'VALVE') {
        if (m.fault || m.ioInputBad || m.ioOutputBad || m.dcState.startsWith('FAILED')) {
          return `${tag} device failure (${m.dcState})`
        }
      } else if ((m.type === 'PID' || m.type === 'AI') && m.pvBad ||
        (m.type === 'DI' || m.type === 'DO') && m.ioBad || m.type === 'AO' && m.bad) {
        return `${tag} has bad signal quality`
      }
    }
  }
}

/** State sequences use the same scan clock and SFC engine as Control Studio. */
export function advanceBatch(
  state: PlantState & { batch: BatchRuntime; phases: Record<string, PhaseDef> },
  dt: number,
  now: number
): { modules: Record<string, AnyModule>; batch: BatchRuntime } {
  const { batch: prev, modules } = state
  if (!prev.phase || !batchBusy(prev.status) || dt <= 0) return { modules, batch: prev }

  const phase = { ...prev.phase, stateTime: prev.phase.stateTime + dt }
  const batch: BatchRuntime = { ...prev, phase }
  const defs = prev.phaseDefs ?? state.phases
  const def = defs[phase.name]
  const scan = (routine: SfcDef) => {
    const sfcs = { [routine.name]: routine }
    const result = advanceSfcs({ ...state, sfcs }, modules, dt)
    return { modules: result.modules, routine: result.sfcs[routine.name] }
  }

  if (phase.state === 'RUNNING' || phase.state === 'RESTARTING') {
    const failure = equipmentFailure(phase, def, modules)
    if (failure) {
      phase.failure = failure
      enterRecovery(phase, 'HOLDING', def)
      batch.status = 'HOLDING'
      log(batch, now, `${phase.name} HOLDING · ${failure}`)
      return { modules, batch }
    }
  }

  if (phase.state === 'HELD') return { modules, batch }
  if (phase.state !== 'RUNNING') {
    if (!phase.recovery || !Object.hasOwn(DONE_STATE, phase.state)) return { modules, batch: prev }
    const result = phase.recovery.steps.length ? scan(phase.recovery) : { modules, routine: undefined }
    phase.recovery = result.routine
    if (!phase.recovery || phase.recovery.status === 'COMPLETE') {
      const target = DONE_STATE[phase.state as RecoveryState]
      phase.state = batch.status = target
      phase.stateTime = 0
      delete phase.recovery
      if (target === 'RUNNING' && def.restartFromStart) batch.phase = newPhaseRuntime(defs, def.name)
      log(batch, now, `Phase ${phase.name} ${target}`)
    }
    return { modules: result.modules, batch }
  }

  const { modules: updated, routine } = scan({
    name: phase.name, area: def.unit, steps: def.steps, status: 'RUNNING',
    active: phase.step, elapsed: phase.elapsed, actionStates: phase.actionStates,
    activeSteps: phase.activeSteps, joinArrivals: phase.joinArrivals
  })
  phase.step = routine.active
  phase.stepName = def.steps[routine.active].name
  phase.elapsed = routine.elapsed
  phase.actionStates = routine.actionStates
  phase.activeSteps = routine.activeSteps
  phase.joinArrivals = routine.joinArrivals
  if (routine.status === 'COMPLETE') {
    phase.state = 'COMPLETE'
    phase.stateTime = 0
    log(batch, now, `Phase ${phase.name} complete`)
    const procedure = prev.procedure ?? PROCEDURE
    if (prev.opIndex + 1 < procedure.length) {
      batch.opIndex++
      batch.phase = newPhaseRuntime(defs, procedure[batch.opIndex])
      log(batch, now, `Phase ${batch.phase.name} running`)
    } else {
      batch.status = 'COMPLETE'
      log(batch, now, `Batch ${batch.id} COMPLETE`)
    }
  }
  return { modules: updated, batch }
}
