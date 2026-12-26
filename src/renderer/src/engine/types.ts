// ---------------------------------------------------------------------------
// BatchLive — core type model
// Mirrors DeltaV control-module concepts: modules, parameters, modes, alarms.
// ---------------------------------------------------------------------------

import type { DeviceStateDescriptors } from './deviceDescriptors'

export type ModuleType = 'PID' | 'AI' | 'AO' | 'DI' | 'DO' | 'MOTOR' | 'VALVE' | 'FB'

/** DeltaV control modes for a function block. IMAN (Initialization Manual) is
 * an actual-mode-only state: the block has a downstream cascade consumer that
 * hasn't accepted Cas/RCas yet ("Not Invited"), so it can't close the loop. */
export type PidTargetMode = 'MAN' | 'AUTO' | 'CAS' | 'ROUT' | 'RCAS' | 'IMAN' | 'OOS'
export type ControlMode = PidTargetMode | 'LO'

/** DeltaV-style alarm priorities (drive banner color + sort order). */
export type AlarmPriority = 'CRITICAL' | 'WARNING' | 'ADVISORY'

export type AlarmType =
  | 'HI_HI'
  | 'HI'
  | 'LO'
  | 'LO_LO'
  | 'DV_HI'
  | 'DV_LO'
  | 'PVBAD'
  | 'FAIL'
  | 'INTERLOCK'

export interface AlarmLimit {
  type: AlarmType
  label: string
  priority: AlarmPriority
  /** Trip setpoint in engineering units (undefined for discrete/fail alarms). */
  limit?: number
  enabled: boolean
  /**
   * Optional explicit numeric priority rank (4-15) that overrides the
   * priority class's default rank (CRITICAL 15 / WARNING 11 / ADVISORY 7)
   * for sort/comparison purposes only. The priority class still controls
   * banner color and label. Undefined uses the class default.
   */
  rank?: number
}

export interface ActiveAlarm {
  id: string
  moduleTag: string
  moduleDesc: string
  type: AlarmType | 'CUSTOM'
  customType?: string
  label: string
  priority: AlarmPriority
  /** Explicit numeric priority rank (4-15) carried from the configured AlarmLimit, if set. */
  rank?: number
  value: number
  unit: string
  active: boolean
  acknowledged: boolean
  /** epoch ms when the alarm went active. */
  time: number
  /** DV09-040: epoch ms of the most recent state change (activation, return to normal or acknowledgement). */
  timeLast?: number
  /** DV09-040: message text captured when the alarm tripped, e.g. the limit that was crossed. */
  message?: string
  /** ISA-18.2 Shelving: epoch ms the shelf expires, or undefined if not shelved. */
  shelvedUntil?: number
  /** DV09-123 repeat annunciation of an unacknowledged device alarm. */
  repeats?: number
  lastAnnunciatedAt?: number
}

/** DeltaV Event Chronicle categories: process alarms plus the operator/system actions that make up the audit trail. */
export type EventCategory =
  | 'ALARM'
  | 'RTN'
  | 'ACK'
  | 'OPERATOR'
  | 'DIAGNOSTIC'
  | 'SECURITY'
  | 'BATCH'
  | 'CONFIGURE'

/** One row of the Alarm & Event Journal — a 21 CFR Part 11 style audit trail entry. */
export interface EventLogEntry {
  id: string
  time: number
  category: EventCategory
  tag: string
  description: string
  user: string
  priority?: AlarmPriority
}

/** A simulated engineering-unit analog measurement. */
export interface AnalogParam {
  value: number
  unit: string
  min: number
  max: number
  decimals: number
}

export interface ModuleDisplayProperties {
  primaryDisplay?: string
  detailDisplay?: string
}

export interface PidModule extends ModuleDisplayProperties {
  templateId?: 'PID_LOOP'
  outputAction?: 'INCREASE_TO_OPEN' | 'DECREASE_TO_OPEN'
  controllerTag?: string
  downloaded?: boolean
  lifecycleOnline?: boolean
  tag: string
  type: 'PID'
  description: string
  area: string
  /** Equipment Module this Control Module belongs to, if any. */
  equipmentModule?: string
  mode: PidTargetMode // target mode (what the operator/host requested)
  /** actual mode the block is executing in; differs from `mode` while shed. */
  actualMode: ControlMode
  /** MODE.NORMAL is configuration/readback metadata; it does not affect execution. */
  normalMode?: PidTargetMode
  /** Requested targets not in MODE.PERMITTED are rejected before they are applied. */
  permittedModes?: PidTargetMode[]
  trackError?: string
  /** DV09-055: RCAS_IN / ROUT_IN written by a simulated external control program. */
  remote?: import('./remoteHost').RemoteHost
  ffError?: string
  pv: number
  sp: number
  out: number // 0-100 %
  unit: string
  pvMin: number
  pvMax: number
  decimals: number
  // tuning
  gain: number
  reset: number // integral time, seconds/repeat
  rate: number // derivative time, seconds
  // cascade linkage
  casSource?: string // tag that supplies remote SP when in CAS
  /** health of the CAS_IN_D remote connection; false forces a shed to Auto (SHED_OPT). */
  casHealthy: boolean
  /** FF_ENABLE/FF_GAIN/FF_VAL: feedforward term (source value * ffGain) added to OUT ahead of the measured disturbance. */
  ffEnable: boolean
  ffGain: number
  ffSource?: string
  /** TRK_IN_D/TRK_VAL: while trackSource is a non-zero tag, OUT is bumplessly forced to trackValueSource (or trackValue). */
  trackEnable: boolean
  trackSource?: string
  trackValueSource?: string
  trackValue: number
  direct: boolean // true = direct acting (PV up -> OUT up)
  /** SP_LO_LIM / SP_HI_LIM: operator, CAS and RCAS setpoints are limited to this range (defaults to the PV range). */
  spLow?: number
  spHigh?: number
  /** RMP_MOD: tag of the ramp module that ramps this loop's setpoint or output. Display reference only; ramping is not simulated. */
  rampModule?: string
  // internal integrator term
  _integral: number
  // derivative-on-measurement state (DeltaV default STRUCTURE: D acts on PV)
  _prevPv: number
  _dFilt: number
  alarms: AlarmLimit[]
  /** STATUS.QUALITY = BAD — PV is frozen (CHARM pulled or controller down). */
  pvBad: boolean
  /** Explicit AI1 -> PID1 -> AO1 strategy. Optional only for older project files. */
  io?: PidIoStrategy
}

export type PidBlockName = 'AI1' | 'PID1' | 'SPLTR1' | 'AO1' | 'AO2'

export interface AnalogSignalRef {
  tag: string
  parameter: 'PV' | 'OUT' | 'OUT_1' | 'OUT_2' | 'OUT_D' | 'OUT_INT' | 'FIRST_OUT' | 'BYPASS'
  block?: PidBlockName
}

export interface PidIoStrategy {
  ai: {
    mode: 'AUTO' | 'MAN'
    raw: number
    out: number
    manualValue: number
    rawBad: boolean
    bad: boolean
  }
  ao: AnalogOutputStage
  ao2?: AnalogOutputStage
  splitter?: SplitterState
  actuation?: 'STAGED' | 'HEAT_COOL'
  aiConnected: boolean
  aoConnected: boolean
  bkcalConnected: boolean
  inputSource?: AnalogSignalRef
  outputSource?: AnalogSignalRef
  output2Source?: AnalogSignalRef
  ao2Connected?: boolean
}

export interface AnalogOutputStage {
  mode: 'CAS' | 'MAN'
  out: number
  manualValue: number
  lowLimit: number
  highLimit: number
  bad: boolean
  limited: boolean
  fault?: boolean
  limitStatus?: 'HIGH' | 'LOW' | 'NONE'
}

export type SplitterCoordinates = [number, number, number, number]
export interface SplitterState {
  mode: 'CAS' | 'AUTO' | 'OOS'
  actualMode: 'CAS' | 'AUTO' | 'IMAN' | 'OOS'
  sp: number
  autoSp: number
  inArray: SplitterCoordinates
  outArray: SplitterCoordinates
  lockval: 'HOLD' | 'Y11'
  hysteresisPct: number
  balTimeSec: number
  spRateUp: number
  spRateDown: number
  out1: number
  out2: number
  bkcal: number
  status: 'GOOD' | 'HIGH_LIMITED' | 'LOW_LIMITED' | 'NOT_INVITED' | 'BAD'
  error: string | null
  inputConnected: boolean
  feedback1Connected: boolean
  feedback2Connected: boolean
  _locked: boolean
  _invited1: boolean
  _invited2: boolean
  _balance1: number
  _balance2: number
  _remaining1: number
  _remaining2: number
}

export interface SplitterPatch {
  mode?: SplitterState['mode']
  sp?: number
  inArray?: SplitterCoordinates
  outArray?: SplitterCoordinates
  lockval?: SplitterState['lockval']
  hysteresisPct?: number
  balTimeSec?: number
  spRateUp?: number
  spRateDown?: number
  inputConnected?: boolean
  feedback1Connected?: boolean
  feedback2Connected?: boolean
}

export interface PidIoPatch {
  inputMode?: 'AUTO' | 'MAN'
  inputManual?: number
  outputMode?: 'CAS' | 'MAN'
  outputManual?: number
  outputLow?: number
  outputHigh?: number
  outputFailed?: boolean
  output2Mode?: 'CAS' | 'MAN'
  output2Manual?: number
  output2Low?: number
  output2High?: number
  output2Failed?: boolean
  splitRange?: boolean
  actuation?: 'STAGED' | 'HEAT_COOL'
  splitter?: SplitterPatch
  aiConnected?: boolean
  aoConnected?: boolean
  bkcalConnected?: boolean
  inputSource?: AnalogSignalRef
  outputSource?: AnalogSignalRef
  output2Source?: AnalogSignalRef
  ao2Connected?: boolean
}

export interface AnalogIndicator extends ModuleDisplayProperties {
  classInstance?: string
  statusText?: string
  tag: string
  type: 'AI'
  description: string
  area: string
  /** Equipment Module this Control Module belongs to, if any. */
  equipmentModule?: string
  pv: number
  unit: string
  pvMin: number
  pvMax: number
  decimals: number
  alarms: AlarmLimit[]
  /** STATUS.QUALITY = BAD — PV is frozen (CHARM pulled or controller down). */
  pvBad: boolean
}

export interface FloatingInputParameter {
  type: 'FLOAT'
  value: number
}

export interface AnalogOutputModule extends ModuleDisplayProperties {
  tag: string
  type: 'AO'
  /** Set only by the opt-in saved configuration/download workflow. */
  downloaded?: boolean
  controllerTag?: string
  description: string
  area: string
  equipmentModule?: string
  mode: 'CAS' | 'AUTO' | 'MAN' | 'OOS'
  actualMode: 'CAS' | 'AUTO' | 'MAN' | 'OOS'
  unit: string
  pvMin: number
  pvMax: number
  decimals: number
  spLow: number
  spHigh: number
  sp: number
  pv: number
  out: number
  manualOutput: number
  bad: boolean
  limited: boolean
  parameters: Record<string, FloatingInputParameter>
  casParameter?: string
  alarms: AlarmLimit[]
}

export interface AnalogOutputPatch {
  pvMin?: number
  pvMax?: number
  unit?: string
  spLow?: number
  spHigh?: number
}

/**
 * DeltaV Device Control (DC1) block state, DC_STATE. Mirrors the real block:
 * two steady states (Passive/Active), their transient "Going to" states, and
 * the failure/special states (Failed, Shutdown/Interlocked, Locked).
 */
export type DcState =
  | 'CONFIRMED_PASSIVE'
  | 'CONFIRMED_ACTIVE'
  | 'GOING_PASSIVE'
  | 'GOING_ACTIVE'
  | 'FAILED_PASSIVE'
  | 'FAILED_ACTIVE'
  | 'SHUTDOWN'
  | 'TRIPPED'
  | 'LOCKED'

/** One evaluated device condition: a live reference whose (optionally inverted) value decides an interlock, permissive or force setpoint. */
export interface DeviceCondition {
  /** Tag of the module whose value is read (PV, state or OUT). */
  source: string
  /** Operator-facing description, at most 24 characters. */
  description: string
  invert?: boolean
  /** Interlock conditions only: ignored while the module BYPASSED parameter is set. */
  bypassable?: boolean
}

export interface DeviceForceSetpoint extends DeviceCondition {
  /** State the device is driven to while the condition is true. */
  state: 'ACTIVE' | 'PASSIVE'
}

export interface DeviceLogicPatch {
  interlockConditions?: DeviceCondition[]
  permissiveConditions?: DeviceCondition[]
  forceSetpoints?: DeviceForceSetpoint[]
  bypassed?: boolean
}

export const DEVICE_LIMITS = { interlocks: 16, permissives: 8, forceSetpoints: 8, description: 24 } as const

export interface MotorModule extends ModuleDisplayProperties {
  descriptors?: DeviceStateDescriptors
  templateId?: 'MTR-11_ILOCK'
  ownedBlocks?: Record<string, FunctionBlockModule>
  downloaded?: boolean
  controllerTag?: string
  interlockInverted?: boolean
  /** DV09-048 device state mask: selects which physical confirmation-bit
   * polarity means "confirmed active" (bit0 vs bit1 wiring). */
  feedbackInverted?: boolean
  /** DV09-048 device state mask: no physical confirmation bit is wired; the
   * device self-confirms by elapsed travel time instead of real feedback. */
  feedbackUnavailable?: boolean
  /** DV09-049 Passive on Timeout: automatically reverts the command to
   * Passive (fail-safe) instead of reporting Failed-Active when a commanded
   * Active transition does not confirm within confirmTimeSec. */
  passiveOnTimeout?: boolean
  /** DV09-049 Trip device option (DEVICE_OPTS): when set, a lost permissive
   * trips an already-Active device to Passive (TRIPPED), instead of only
   * blocking a new Passive->Active start. Default off → behavior unchanged. */
  tripEnabled?: boolean
  /** Runtime latch: true while the device is tripped by a lost permissive. */
  tripped?: boolean
  /** DV09-049 SP Track device option (DEVICE_OPTS): when set, SP_D tracks PV_D
   * while the command is overridden (interlock/locked/tripped), so control
   * returns bumpless and the operator must re-command Active. Default off. */
  spTrack?: boolean
  tag: string
  type: 'MOTOR'
  /** Up to 16 interlock conditions; any true (or Bad) condition trips the device to Passive. */
  interlockConditions?: DeviceCondition[]
  /** Up to 8 permissive conditions; all must be true to leave Passive. */
  permissiveConditions?: DeviceCondition[]
  /** Up to 8 force setpoints; the first true condition drives the command to its state. */
  forceSetpoints?: DeviceForceSetpoint[]
  /** BYPASSED: interlock conditions marked bypassable are ignored. */
  bypassed?: boolean
  description: string
  area: string
  /** Equipment Module this Control Module belongs to, if any. */
  equipmentModule?: string
  running: boolean
  commanded: boolean
  /** true while transitioning / feedback mismatch. */
  fault: boolean
  /** INTERLOCK_D: true = tripped (forces Passive / Shutdown). */
  interlock: boolean
  /** PERMISSIVE_D: must be true to leave Passive when permissiveRequired is set. */
  permissiveOk: boolean
  /** Permissive device option — gates Passive -> Active transitions. */
  permissiveRequired: boolean
  /** Reset Required device option — after a trip, stays Locked until RESET_D. */
  resetRequired: boolean
  /** DC_STATE = Locked, awaiting an explicit RESET_D (operator Reset). */
  locked: boolean
  /** CFM_ACT_TIME / CFM_PASS_TIME — seconds allowed to confirm a transition. */
  confirmTimeSec: number
  /** TRAVEL_TIMER — seconds elapsed in the current transition. */
  travelTimer: number
  dcState: DcState
  runtimeHrs: number
  alarms: AlarmLimit[]
  /** When set, INTERLOCK_D is driven automatically every scan from this tag's live boolean value (e.g. an OR/latch FB block), instead of only the manual Force Interlock toggle. */
  interlockSource?: string
  /** Live PERMISSIVE_D source; missing or Bad feedback denies a new start. */
  permissiveSource?: string
  ioInputBad?: boolean
  ioOutputBad?: boolean
  outputCommand?: boolean
  appliedCommand?: boolean
  /** When set, SP_D (commanded) is driven automatically every scan from this tag's live boolean value, overriding manual Start/Stop — how an interlock scheme actually drives equipment, not just alarms on a screen. */
  commandSource?: string
}

export interface ValveModule extends ModuleDisplayProperties {
  twoStage?: boolean
  bulk?: boolean
  descriptors?: DeviceStateDescriptors
  /** State names for a two-position device whose positions are not Open/Closed (for example a RECIRC/TRANSFER diverter).
   * Used for command buttons and state words when no deployed Named Set descriptors are mapped. */
  stateNames?: { passive: string; active: string }
  downloaded?: boolean
  controllerTag?: string
  interlockInverted?: boolean
  /** DV09-048 device state mask: selects which physical confirmation-bit
   * polarity means "confirmed active" (bit0 vs bit1 wiring). */
  feedbackInverted?: boolean
  /** DV09-048 device state mask: no physical confirmation bit is wired; the
   * device self-confirms by elapsed travel time instead of real feedback. */
  feedbackUnavailable?: boolean
  /** DV09-049 Passive on Timeout: automatically reverts the command to
   * Passive (fail-safe) instead of reporting Failed-Active when a commanded
   * Active transition does not confirm within confirmTimeSec. */
  passiveOnTimeout?: boolean
  /** DV09-049 Trip device option (DEVICE_OPTS): when set, a lost permissive
   * trips an already-Active device to Passive (TRIPPED), instead of only
   * blocking a new Passive->Active start. Default off → behavior unchanged. */
  tripEnabled?: boolean
  /** Runtime latch: true while the device is tripped by a lost permissive. */
  tripped?: boolean
  /** DV09-049 SP Track device option (DEVICE_OPTS): when set, SP_D tracks PV_D
   * while the command is overridden (interlock/locked/tripped), so control
   * returns bumpless and the operator must re-command Active. Default off. */
  spTrack?: boolean
  tag: string
  type: 'VALVE'
  interlockConditions?: DeviceCondition[]
  permissiveConditions?: DeviceCondition[]
  forceSetpoints?: DeviceForceSetpoint[]
  bypassed?: boolean
  description: string
  area: string
  /** Equipment Module this Control Module belongs to, if any. */
  equipmentModule?: string
  /** command open (true) / closed (false) for on-off valves. */
  commandedOpen: boolean
  open: boolean
  fault: boolean
  /** INTERLOCK_D: true = tripped (forces Passive / Shutdown). */
  interlock: boolean
  /** PERMISSIVE_D: must be true to leave Passive when permissiveRequired is set. */
  permissiveOk: boolean
  /** Permissive device option — gates Passive -> Active transitions. */
  permissiveRequired: boolean
  /** Reset Required device option — after a trip, stays Locked until RESET_D. */
  resetRequired: boolean
  /** DC_STATE = Locked, awaiting an explicit RESET_D (operator Reset). */
  locked: boolean
  /** CFM_ACT_TIME / CFM_PASS_TIME — seconds allowed to confirm a transition (valve travel time). */
  confirmTimeSec: number
  /** TRAVEL_TIMER — seconds elapsed in the current transition. */
  travelTimer: number
  dcState: DcState
  alarms: AlarmLimit[]
  /** When set, INTERLOCK_D is driven automatically every scan from this tag's live boolean value (e.g. an OR/latch FB block), instead of only the manual Force Interlock toggle. */
  interlockSource?: string
  /** Live PERMISSIVE_D source; missing or Bad feedback denies a new open. */
  permissiveSource?: string
  ioInputBad?: boolean
  ioOutputBad?: boolean
  outputCommand?: boolean
  appliedCommand?: boolean
  /** When set, SP_D (commandedOpen) is driven automatically every scan from this tag's live boolean value, overriding manual Open/Close — how an interlock scheme actually drives equipment, not just alarms on a screen. */
  commandSource?: string
}

export interface DiscreteInput extends ModuleDisplayProperties {
  tag: string
  type: 'DI'
  description: string
  area: string
  /** Equipment Module this Control Module belongs to, if any. */
  equipmentModule?: string
  state: boolean
  mode?: 'AUTO' | 'OOS'
  ioBad?: boolean
  alarmOnValue?: boolean
  activeDescriptor: string
  inactiveDescriptor: string
  alarms: AlarmLimit[]
}

export interface DiscreteOutput extends ModuleDisplayProperties {
  tag: string
  type: 'DO'
  description: string
  area: string
  /** Equipment Module this Control Module belongs to, if any. */
  equipmentModule?: string
  state: boolean
  commanded: boolean
  mode?: 'AUTO' | 'OOS'
  ioBad?: boolean
  activeDescriptor: string
  inactiveDescriptor: string
  alarms: AlarmLimit[]
}

/** Math/Logic/Timer/Analog-Control utility blocks (DeltaV Function Block
 * Reference categories: I/O, Math, Logical, Timer/Counter, and Analog
 * Control blocks). Operator/engineer-creatable from the Control Studio
 * palette, each wired to a constant or to another module's live value.
 * Codes are the exact DeltaV Function Block Reference abbreviations
 * (D800018X012), e.g. MLTY = Multiply, RTO = Ratio, OND/OFFD = On/Off-Delay
 * Timer, RET = Retentive Timer, SCLR = Scaler, SGCR = Signal Characterizer,
 * SGGN = Signal Generator, SGSL = Signal Selector, SPLTR = Splitter. */
export type FbBlockType =
  // I/O Blocks
  | 'ALARM'
  | 'MAI'
  | 'FFMDI'
  | 'FFMDO'
  | 'PIN'
  // Math Blocks
  | 'ABS'
  | 'ADD'
  | 'ARITH'
  | 'CMP'
  | 'DIV'
  | 'INT'
  | 'MLTY'
  | 'SUB'
  // Timer/Counter Blocks
  | 'CTR'
  | 'DTE'
  | 'OFFD'
  | 'OND'
  | 'RET'
  | 'TP'
  // Logical Blocks
  | 'ACT'
  | 'AND'
  | 'BDE'
  | 'BFI'
  | 'BFO'
  | 'CND'
  | 'MLTX'
  | 'NDE'
  | 'NOT'
  | 'OR'
  | 'PDE'
  | 'RS'
  | 'SR'
  // Analog Control Blocks
  | 'BG'
  | 'CALC'
  | 'CTLSL'
  | 'DT'
  | 'FLTR'
  | 'INSEL'
  | 'ISELX'
  | 'LE'
  | 'LL'
  | 'LIM'
  | 'MANLD'
  | 'RAMP'
  | 'RTLM'
  | 'RTO'
  | 'SCLR'
  | 'SGCR'
  | 'SGGN'
  | 'SGSL'
  | 'SPLTR'

export type FbCompareOp = '>' | '<' | '>=' | '<=' | '=='

/** One function-block input: either an operator-entered constant, or a live
 * reference to another module's value (PV/OUT/state, resolved each tick). */
export interface FbInputRef {
  kind: 'const' | 'ref'
  value: number
  tag?: string
  parameter?: AnalogSignalRef['parameter']
  block?: PidBlockName
}

export interface FunctionBlockModule extends ModuleDisplayProperties {
  tag: string
  type: 'FB'
  fbType: FbBlockType
  description: string
  area: string
  /** Equipment Module this Control Module belongs to, if any. */
  equipmentModule?: string
  in1: FbInputRef
  in2: FbInputRef
  /** BG/ARITH: gain. RTO: ratio. RAMP/RTLM: rate (EU/s). SCLR/SGCR: scale factor. */
  gain: number
  /** BG/ARITH: bias. LIM: low limit. SCLR: input low. RAMP/SPLTR: target/threshold. */
  bias: number
  /** CMP/CND/CTLSL/INSEL/ISELX/SGSL: comparison or selection operator. */
  cmpOp: FbCompareOp
  /** CALC/ACT: arithmetic. CND also supports comparisons. Inputs are IN1/IN2 (no eval). */
  expr: string
  expressionError?: string
  bypass?: boolean
  armTrap?: boolean
  resetTrap?: boolean
  firstOut?: number
  firstOutBad?: boolean
  outDiscrete?: boolean
  _trapPrevious?: number
  _trapAwaitClear?: boolean
  /** OND/OFFD/RET/TP/DT/FLTR/LL/PIN/SGGN: delay, time constant, or period in seconds. */
  delaySec: number
  /** CTR: trip value. BFO/FFMDO: bit index to extract. */
  tripValue: number
  /** CTR: true = count up, false = count down from 0. */
  countUp: boolean
  /** Computed result (1/0 for logic/timer/counter types). */
  out: number
  bad?: boolean
  splitter?: SplitterState
  bkcal1Source?: AnalogSignalRef
  bkcal2Source?: AnalogSignalRef
  alarms: AlarmLimit[]
  _timerElapsed: number
  _timerOutput: boolean
  _count: number
  _prevIn: boolean
  /** LL: previous sample of IN1, for the lead term. */
  _prevValue: number
  /** DT (Deadtime): rolling {time, value} queue used to replay IN1 after delaySec. */
  _buffer: { t: number; v: number }[]
}

export type AnyModule =
  | PidModule
  | AnalogIndicator
  | AnalogOutputModule
  | MotorModule
  | ValveModule
  | DiscreteInput
  | DiscreteOutput
  | FunctionBlockModule

export interface TrendPoint {
  t: number
  values: Record<string, number>
}

export interface PlantState {
  photoPlant?: import('./photoPlant').PhotoPlantState
  /** Per-module scan multiples and manual execution order (DV09-021); absent means every module runs each step. */
  moduleScheduling?: import('./moduleScheduling').ModuleScheduling
  time: number
  running: boolean
  speed: number // sim speed multiplier
  areas: string[]
  modules: Record<string, AnyModule>
  alarms: ActiveAlarm[]
  // physical process reservoirs the engine integrates
  process: {
    feedTankLevel: number // %
    reactorLevel: number // %
    reactorTemp: number // degC
    headerPressure: number // kPa
    feedFlow: number // m3/h
    productFlow: number // m3/h
    reactorConc: number // %
  }
}
