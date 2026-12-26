import type { SfcDef, SfcCondition } from '../engine/sfc'
import { sfcEditorDefinition, type SfcLifecycle } from '../engine/sfcLifecycle'
import type { StrategyMember } from './strategyMembers'

// Reference links do not change the configured owner of a unit-level SFC.
export function equipmentCharts(tag: string, members: StrategyMember[], charts: Record<string, SfcDef>,
  lifecycles: Record<string, SfcLifecycle>): SfcDef[] {
  const controls = new Set(members.filter(m => m.menu === 'module').map(m => m.name))
  const mentions = (expression?: string): boolean => {
    const paths = expression?.toUpperCase().matchAll(/(?:^|[^A-Z0-9_-])([A-Z0-9_-]+)\//g)
    return paths ? Array.from(paths).some(match => controls.has(match[1])) : false
  }
  const reads = (condition?: SfcCondition): boolean => !!condition && (
    'tag' in condition ? controls.has(condition.tag) : condition.kind === 'expression' && mentions(condition.text))
  return Object.values(charts).map(chart => sfcEditorDefinition(chart, lifecycles[chart.name]))
    .filter(chart => chart.equipmentModule === tag || chart.steps.some(step =>
      reads(step.transition) || step.alternatives?.some(route => reads(route.condition)) ||
      step.actions.some(action => controls.has(action.tag) || reads(action.timingCondition) ||
        mentions(action.confirm?.expression) || mentions(action.confirm?.timeoutExpression) ||
        ('expression' in action && mentions(action.expression)))))
}
