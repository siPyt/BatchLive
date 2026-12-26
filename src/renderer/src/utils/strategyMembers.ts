import type { AnyModule } from '../engine/types'
import type { SfcDef } from '../engine/sfc'
import { sfcConfiguredMetadata, type SfcLifecycle } from '../engine/sfcLifecycle'
import { fmt } from './format'

const TYPE_BADGE: Record<AnyModule['type'], string> = {
  AO: 'AO',
  PID: 'PID',
  AI: 'AI',
  MOTOR: 'MTR',
  VALVE: 'XV',
  DI: 'DI',
  DO: 'DO',
  FB: 'FB'
}

function statusText(m: AnyModule): { text: string; color: string } {
  switch (m.type) {
    case 'PID':
      return { text: `${fmt(m.pv, m.decimals)} ${m.unit} · ${m.mode}`, color: 'var(--dv-pv)' }
    case 'AI':
      return { text: `${fmt(m.pv, m.decimals)} ${m.unit}`, color: 'var(--dv-pv)' }
    case 'AO':
      return { text: `${fmt(m.out, 1)} % - ${m.actualMode} - ${m.bad ? 'Bad' : 'Good'}`,
        color: m.bad ? 'var(--dv-critical)' : 'var(--dv-pv)' }
    case 'MOTOR':
      return m.fault
        ? { text: 'FAULT', color: '#c0202a' }
        : { text: m.running ? 'RUNNING' : 'STOPPED', color: m.running ? '#1f8a4c' : 'var(--dv-text-mute)' }
    case 'VALVE':
      return m.fault
        ? { text: 'FAULT', color: '#c0202a' }
        : { text: m.open ? 'OPEN' : 'CLOSED', color: m.open ? '#1f8a4c' : 'var(--dv-text-mute)' }
    case 'FB':
      return { text: `${m.fbType} = ${fmt(m.out, 2)}`, color: 'var(--dv-pv)' }
    default:
      return {
        text: m.state ? m.activeDescriptor : m.inactiveDescriptor,
        color: m.state ? '#1f8a4c' : 'var(--dv-text-mute)'
      }
  }
}

export interface StrategyMember {
  key: string
  name: string
  area: string
  parentEm?: string
  type: string
  menu: 'module' | 'sfc'
  status: { text: string; color?: string }
}

// Explorer and the equipment editor must agree even while an SFC has undeployed changes.
export function strategyMembers(modules: Record<string, AnyModule>, sfcs: Record<string, SfcDef>,
  lifecycles: Record<string, SfcLifecycle>): StrategyMember[] {
  const members: StrategyMember[] = Object.values(modules).map(m => ({
    key: 'mod:' + m.tag, name: m.tag, area: m.area, parentEm: m.equipmentModule,
    type: TYPE_BADGE[m.type] + ' · ' + m.description, menu: 'module', status: statusText(m)
  }))
  for (const runtime of Object.values(sfcs)) {
    const meta = sfcConfiguredMetadata(runtime, lifecycles[runtime.name])
    members.push({ key: 'sfc:' + runtime.name, name: runtime.name, area: meta.area, parentEm: meta.equipmentModule,
      type: 'SFC · ' + (meta.description ?? runtime.name), menu: 'sfc', status: { text: runtime.status } })
  }
  return members
}
