import { useState, type ReactNode } from 'react'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { RibbonGlyph, type GlyphName } from '../components/StudioRibbonIcons'
const UNAVAILABLE = 'This category is unavailable'
export const FILTER_GROUPS = ['Quick Configuration', 'User-defined 1', 'User-defined 2', 'Common Configuration',
  'Advanced Configuration', 'I/O References', 'Connectors', 'On-line'] as const
const FILTER_LABEL: Record<string, string> = {
  'Quick Configuration': 'Quick config', 'User-defined 1': 'User-defined 1', 'User-defined 2': 'User-defined 2',
  'Common Configuration': 'Common configuration', 'Advanced Configuration': 'Advanced configuration',
  'I/O References': 'I/O References', Connectors: 'Connectors', 'On-line': 'On-line'
}
const USER_GROUPS = FILTER_GROUPS.slice(0, 3)
const SYSTEM_GROUPS = FILTER_GROUPS.slice(3)
export function BlockIcon({ size = 16, analog = false }: { size?: number; analog?: boolean }): JSX.Element {
  return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="cs7-bicon">
    <rect x={0.5} y={0.5} width={15} height={15} fill="#1d2a8c" stroke="#0b1250" />
    <path d={analog ? 'M2,10 Q4,3 6,8 T10,8 T14,5' : 'M2,11 H4 V5 H7 V11 H9 V5 H12 V11 H14'} fill="none" stroke="#ffe23b" strokeWidth={1.4} />
  </svg>
}

/** A ribbon button: large (icon over label) or small (icon beside label). */
export function RBtn({ glyph, label, small, active, onClick, off }: { glyph: GlyphName; label: string; small?: boolean; active?: boolean; onClick?: () => void; off?: string }): JSX.Element {
  return <button type="button" className={'cs7-rb' + (small ? ' small' : '') + (active ? ' active' : '')} disabled={!!off} title={off ?? label}
    aria-label={label} aria-pressed={active} onClick={onClick}>
    <RibbonGlyph name={glyph} size={small ? 14 : 30} /><span>{label}</span>
  </button>
}
export const RGroup = ({ label, children }: { label: string; children: ReactNode }): JSX.Element =>
  <div className="cs7-rgroup"><div className="cs7-rgroup-body">{children}</div><div className="cs7-rgroup-label">{label}</div></div>
export const RStack = ({ children }: { children: ReactNode }): JSX.Element => <div className="cs7-rstack">{children}</div>
export function PaletteHead({ label, open, onClick }: { label: string; open?: boolean; onClick?: () => void }): JSX.Element {
  return <button type="button" className={'cs7-pal-head' + (open ? ' open' : '')} disabled={!onClick} title={onClick ? label : UNAVAILABLE} onClick={onClick}>
    <span className="cs7-pal-ico" aria-hidden="true">{open ? '▾' : '▸'}</span>{label}</button>
}
export function FilterDialog({ current, onOk, onClose }: { current: string[]; onOk: (picked: string[]) => void; onClose: () => void }): JSX.Element {
  const [picked, setPicked] = useState<string[]>(current)
  const box = (g: string): JSX.Element => <label key={g} className="w10-check w10-check-tight"><input type="checkbox" aria-label={FILTER_LABEL[g]}
    checked={picked.includes(g)} onChange={() => setPicked(p => p.includes(g) ? p.filter(x => x !== g) : [...p, g])} /><span>{FILTER_LABEL[g]}</span></label>
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cs7-filter" label="Parameter Filtering" onClose={onClose}>
      <div className="cs7-filter-body">
        <div className="cs7-filter-groups">
          <fieldset className="w10-group"><legend>User group</legend><div className="w10-checks">{USER_GROUPS.map(box)}</div></fieldset>
          <fieldset className="w10-group"><legend>System group</legend><div className="w10-checks">{SYSTEM_GROUPS.map(box)}</div></fieldset>
        </div>
        <div className="cs7-ps-buttons">
          <button type="button" className="w10-btn w10-default" onClick={() => { onOk(picked); onClose() }}>OK</button>
          <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="w10-btn" onClick={() => setPicked([...FILTER_GROUPS])}>Select All</button>
        </div>
      </div>
    </SimulatorDialog>
  )
}

export type Cs7Tab = 'Home' | 'On-Line' | 'Diagram' | 'View'
