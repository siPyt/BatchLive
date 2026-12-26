import type { AnyModule } from './types'
import type { SfcAction, SfcCondition, CompareOp } from './sfc'
import { parsePidActualMode, parsePidTargetMode, pidTargetAllowed } from './pidModes'
import { booleanParameterReferenceError, namedParameterReferenceError, type SfcExpressionContext } from './sfcParameters'
import { logicError, looksLikeLogic } from './sfcLogic'

export type ExpressionResult<T> = { value: T; error?: never } | { error: string; value?: never }

function path(text: string): { tag: string; parameter: string } | null {
  const match = unquote(text).match(/^(?:\^\/|\/\/|\/)?([A-Za-z0-9_$-]+)\/([A-Za-z0-9_/.]+)$/)
  return match ? { tag: match[1].toUpperCase(), parameter: match[2].toUpperCase() } : null
}

function unquote(text: string): string {
  return text.trim().replace(/^(['"])(.*)\1$/, '$2')
}

function numericLiteral(text: string): number {
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN
}

function namedExpression(text: string, operator: ':=' | '=', context?: SfcExpressionContext):
  ExpressionResult<{ parameter: string; namedSet: string; entry: string }> | null {
  const pattern = operator === ':=' ? /^'([A-Za-z0-9_$-]+)(?:\.CV)?'\s*:=\s*'([^':]+):([^']+)'$/ :
    /^'([A-Za-z0-9_$-]+)(?:\.CV)?'\s*=\s*'([^':]+):([^']+)'$/
  const match = text.trim().match(pattern)
  if (!match) return null
  const parameter = match[1].toUpperCase()
  const error = namedParameterReferenceError(parameter, match[2], match[3], context)
  return error ? { error } : { value: { parameter, namedSet: match[2], entry: match[3] } }
}

/** A discrete literal: 0/1, or a Named Set state ('mtr2-sp:START') whose configured value is 0 or 1. */
function discreteValue(value: string, context?: SfcExpressionContext): { value: '0' | '1'; error?: never } | { error: string; value?: never } {
  if (value === '0' || value === '1') return { value }
  const named = value.match(/^([^':\s]+):(.+)$/)
  if (!named) return { error: 'Discrete assignment requires 0 or 1' }
  const set = context && Object.hasOwn(context.sets, named[1]) ? context.sets[named[1]] : undefined
  if (!set) return { error: `Named Set ${named[1]} is unavailable; configure/transfer setup data` }
  const entry = set.entries.find(item => item.name === named[2])
  if (!entry) return { error: `Case-sensitive state ${named[1]}:${named[2]} does not exist` }
  return entry.value === 0 || entry.value === 1 ? { value: String(entry.value) as '0' | '1' } :
    { error: `${value} has value ${entry.value}; a discrete device command needs a state with value 0 or 1` }
}

export function parseSfcAssignment(text: string, modules: Record<string, AnyModule>, context?: SfcExpressionContext): ExpressionResult<SfcAction> {
  const named = namedExpression(text, ':=', context)
  if (named) {
    if (named.error !== undefined) return { error: named.error }
    if (!context) return { error: 'Named Set assignments require an SFC parameter context' }
    return { value: { kind: 'namedSet', tag: context.name, ...named.value } }
  }
  const match = text.trim().match(/^(.+?)\s*:=\s*(.+)$/)
  const reference = match ? path(match[1]) : null
  if (!match || !reference) return { error: 'Use a supported quoted module/block/parameter path := value assignment' }
  const module = modules[reference.tag]
  if (!module) return { error: `Module ${reference.tag} does not exist` }
  const parameter = reference.parameter
  const value = unquote(match[2])
  const tag = module.tag
  const analogBlock = module.type === 'AO' ? 'AO1' : module.type === 'PID' ? 'PID1' : ''
  if (analogBlock && parameter === `${analogBlock}/MODE.TARGET`) {
    const parsed = parsePidTargetMode(value)
    const mode = module.type === 'AO' && parsed && !['MAN', 'AUTO', 'CAS', 'OOS'].includes(parsed) ? undefined : parsed
    if (!mode) return { error: 'Unsupported target mode for this module' }
    if (module.type === 'PID' && !pidTargetAllowed(module, mode)) return { error: `${mode} is not in ${tag} MODE.PERMITTED` }
    return { value: { kind: 'mode', tag, mode } }
  }
  if (analogBlock && [`${analogBlock}/SP.CV`, `${analogBlock}/OUT.CV`].includes(parameter)) {
    const kind = parameter.endsWith('/SP.CV') ? 'sp' : 'out'
    const numeric = numericLiteral(value)
    if (!Number.isFinite(numeric)) {
      const raw = match[2].trim()
      const problem = logicError(raw, modules, context, 'number')
      if (problem === null) return { value: { kind, tag, value: 0, expression: raw } }
      return { error: /['"]/.test(raw) || looksLikeLogic(raw) ? problem : 'Assignment requires a finite numeric literal' }
    }
    return { value: { kind, tag, value: numeric } }
  }
  if (module.type === 'AO') {
    const aoParam = parameter.replace(/\.CV$/i, '')
    if (!parameter.includes('/') && Object.hasOwn(module.parameters ?? {}, aoParam)) {
      const numeric = numericLiteral(value)
      if (!Number.isFinite(numeric)) return { error: 'Assignment requires a finite numeric literal' }
      return { value: { kind: 'aoParam', tag, parameter: aoParam, value: numeric } }
    }
  }
  const discrete = discreteValue(value, context)
  if (discrete.error !== undefined) return { error: discrete.error }
  const on = discrete.value === '1'
  if ((module.type === 'MOTOR' || module.type === 'VALVE') && parameter === 'DC1/RESET_D.CV') {
    return { value: { kind: 'deviceReset', tag, reset: on } }
  }
  // The device command is DC1/SP_D (a Named Set state such as 'mtr2-sp:START' or 0/1); OUT_D stays accepted.
  if (module.type === 'MOTOR' && (parameter === 'DC1/OUT_D.CV' || parameter === 'DC1/SP_D.CV')) return { value: { kind: 'motor', tag, run: on } }
  if (module.type === 'VALVE' && (parameter === 'DC1/OUT_D.CV' || parameter === 'DC1/SP_D.CV')) return { value: { kind: 'valve', tag, open: on } }
  if (module.type === 'DO' && parameter === 'DO1/SP_D.CV') return { value: { kind: 'do', tag, on } }
  return { error: `Unsupported assignment path ${tag}/${parameter}; use a supported module path or configured Named Set expression` }
}

/** Simple forms keep their dedicated condition kinds; anything else is tried as a full SFC expression. */
export function parseSfcCondition(text: string, modules: Record<string, AnyModule>, context?: SfcExpressionContext): ExpressionResult<SfcCondition> {
  const simple = parseSimpleCondition(text, modules, context)
  if (simple.error === undefined) return simple
  // A malformed or negative T_ACTIVE threshold keeps its dedicated timer error instead of becoming an expression.
  if (/^T_ACTIVE\s*>=\s*[+\-0-9.eE]*\s*s?$/i.test(text.trim())) return simple
  const problem = logicError(text, modules, context, 'boolean')
  if (problem === null) return { value: { kind: 'expression', text: text.trim() } }
  return looksLikeLogic(text) ? { error: problem } : simple
}

function parseSimpleCondition(text: string, modules: Record<string, AnyModule>, context?: SfcExpressionContext): ExpressionResult<SfcCondition> {
  const boolean = text.trim().match(/^'([A-Za-z0-9_$-]+)(?:\.CV)?'\s*=\s*(TRUE|FALSE|0|1)$/i)
  if (boolean) {
    const parameter = boolean[1].toUpperCase()
    const error = booleanParameterReferenceError(parameter, context)
    return error ? { error } : { value: { kind: 'boolean', parameter, value: /^(TRUE|1)$/i.test(boolean[2]) } }
  }
  const named = namedExpression(text, '=', context)
  if (named) return named.error !== undefined ? { error: named.error } : { value: { kind: 'namedSet', ...named.value } }
  const trimmed = text.trim()
  if (/^TRUE$/i.test(trimmed)) return { value: { kind: 'always' } }
  const timer = trimmed.match(/^T_ACTIVE\s*>=\s*([+0-9.eE-]+)\s*s?$/i)
  if (timer) {
    const seconds = Number(timer[1])
    return Number.isFinite(seconds) && seconds >= 0 ? { value: { kind: 'timer', seconds } } :
      { error: 'Timer must be finite and nonnegative' }
  }

  const match = trimmed.match(/^(.+?)\s*(>=|<=|>|<|=)\s*(.+)$/)
  const reference = match ? path(match[1]) : null
  if (!match || !reference) return { error: 'Use TRUE, T_ACTIVE >= seconds, or a supported module-path comparison' }
  const module = modules[reference.tag]
  if (!module) return { error: `Module ${reference.tag} does not exist` }
  const parameter = reference.parameter
  const value = unquote(match[3])
  const tag = module.tag
  const analogBlock = module.type === 'AO' ? 'AO1' : module.type === 'PID' ? 'PID1' : ''
  if (match[2] === '=' && analogBlock && parameter === `${analogBlock}/MODE.ACTUAL`) {
    const parsed = parsePidActualMode(value)
    const mode = module.type === 'AO' && parsed && !['MAN', 'AUTO', 'CAS', 'OOS'].includes(parsed) ? undefined : parsed
    return mode ? { value: { kind: 'mode', tag, mode } } : { error: 'Unsupported actual mode for this module' }
  }
  if (match[2] === '=' && module.type === 'DI' && parameter === 'DI1/PV_D.CV' && ['0', '1'].includes(value)) {
    return { value: { kind: 'discrete', tag, state: value === '1' } }
  }
  if (match[2] === '=' && parameter === 'DC1/PV_D.CV' && (module.type === 'MOTOR' || module.type === 'VALVE')) {
    // 'mtr2-pv:RUNNING' compares the device state with a Named Set state whose value is 0/1.
    const state = /^[01]$/.test(value) || !/^[^':\s]+:.+$/.test(value) ? undefined : discreteValue(value, context)
    if (state?.error !== undefined) return { error: state.error }
    const bit = state ? state.value : value
    if (bit === '0' || bit === '1') {
      if (module.type === 'MOTOR') return { value: { kind: 'motorRunning', tag, running: bit === '1' } }
      return { value: { kind: 'valveOpen', tag, open: bit === '1' } }
    }
  }
  const numeric = numericLiteral(value)
  if (!Number.isFinite(numeric) || !['>', '<', '>=', '<='].includes(match[2])) return { error: 'Unsupported comparison or nonfinite value' }
  const op = match[2] as CompareOp
  if (((module.type === 'PID' || module.type === 'AI') && (parameter === 'AI1/PV.CV' || (module.type === 'PID' && parameter === 'PID1/PV.CV'))) ||
    module.type === 'AO' && parameter === 'AO1/PV.CV') return { value: { kind: 'pv', tag, op, value: numeric } }
  if (module.type === 'PID' && parameter === 'PID1/OUT.CV' ||
    module.type === 'AO' && parameter === 'AO1/OUT.CV') return { value: { kind: 'out', tag, op, value: numeric } }
  return { error: `Unsupported condition path ${tag}/${parameter}; use a supported feedback path or configured Named Set expression` }
}

export function parseSfcBooleanAction(text: string, context?: SfcExpressionContext): ExpressionResult<SfcAction> {
  const match = text.trim().match(/^'([A-Za-z0-9_$-]+)(?:\.CV)?'$/i)
  if (!match) return { error: "Boolean action requires a quoted local parameter reference, for example 'ACTIVE.CV'; not an assignment" }
  const parameter = match[1].toUpperCase()
  const error = booleanParameterReferenceError(parameter, context)
  return error || !context ? { error: error ?? 'Boolean action requires an SFC context' } :
    { value: { kind: 'boolean', tag: context.name, parameter } }
}

export function parseSfcBlockAction(text: string, context?: SfcExpressionContext): ExpressionResult<SfcAction> {
  const match = text.trim().match(/^'([A-Za-z0-9_$-]+)'$/)
  const block = match?.[1].toUpperCase()
  return block && context && Object.hasOwn(context.blocks ?? {}, block) ?
    { value: { kind: 'block', tag: context.name, block } } :
    { error: "Non-Boolean action requires an existing local function block reference, for example 'TIMECHK'" }
}

export function assignmentExpression(action: SfcAction, module?: AnyModule): string {
  if (action.kind === 'block') return `'${action.block}'`
  if (action.kind === 'boolean') return `'${action.parameter}.CV'`
  if (action.kind === 'namedSet') return `'${action.parameter}' := '${action.namedSet}:${action.entry}'`
  if (action.kind === 'aoParam') return `'^/${action.tag}/${action.parameter}.CV' := ${action.value}`
  const block = module?.type === 'AO' ? 'AO1' : 'PID1'
  if (action.kind === 'mode') return `'^/${action.tag}/${block}/MODE.TARGET' := ${action.mode}`
  if (action.kind === 'sp' || action.kind === 'out') return `'^/${action.tag}/${block}/${action.kind.toUpperCase()}.CV' := ${action.expression ?? action.value}`
  if (action.kind === 'do') return `'^/${action.tag}/DO1/SP_D.CV' := ${Number(action.on)}`
  if (action.kind === 'deviceReset') return `'^/${action.tag}/DC1/RESET_D.CV' := ${Number(action.reset)}`
  return `'^/${action.tag}/DC1/SP_D.CV' := ${Number(action.kind === 'motor' ? action.run : action.open)}`
}

export function conditionExpression(condition: SfcCondition, module?: AnyModule): string {
  if (condition.kind === 'expression') return condition.text
  if (condition.kind === 'boolean') return `'${condition.parameter}.CV' = ${condition.value ? 'TRUE' : 'FALSE'}`
  if (condition.kind === 'namedSet') return `'${condition.parameter}' = '${condition.namedSet}:${condition.entry}'`
  if (condition.kind === 'always') return 'TRUE'
  if (condition.kind === 'timer') return `T_ACTIVE >= ${condition.seconds}`
  if (condition.kind === 'discrete') return `'^/${condition.tag}/DI1/PV_D.CV' = ${Number(condition.state)}`
  if (condition.kind === 'mode') return `'^/${condition.tag}/${module?.type === 'AO' ? 'AO1' : 'PID1'}/MODE.ACTUAL' = ${condition.mode}`
  if (condition.kind === 'motorRunning' || condition.kind === 'valveOpen') {
    return `'^/${condition.tag}/DC1/PV_D.CV' = ${Number(condition.kind === 'motorRunning' ? condition.running : condition.open)}`
  }
  const block = module?.type === 'AO' ? 'AO1' : condition.kind === 'pv' ? 'AI1' : 'PID1'
  return `'^/${condition.tag}/${block}/${condition.kind.toUpperCase()}.CV' ${condition.op} ${condition.value}`
}
