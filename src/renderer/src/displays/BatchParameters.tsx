import { useState, type MouseEvent } from 'react'
import { FILTER_GROUPS as groups } from './BatchRibbon'
import { FilterDialog } from './BatchRibbon'

export interface BatchRow {
  name: string
  path?: string
  value: string
  category: string
  connection?: string
  type?: string
  instance?: string
  description?: string
  user?: boolean
  quick?: boolean
  open?: () => void
  menu?: (e: MouseEvent) => void
}

// Batch classes have categories and connection types, but no user-defined filter
// memberships. Keep those groups empty until a definition actually supplies them.
export function batchRowVisible(row: BatchRow, filters: string[], online: boolean): boolean {
  if (filters.includes('Common Configuration')) return true
  if (filters.includes('Quick Configuration') && (row.quick || row.user)) return true
  if (filters.includes('On-line') && online) return true
  if (filters.includes('I/O References') &&
    (row.category === 'I/O' || /reference/i.test(row.type ?? ''))) return true
  if (filters.includes('Connectors') && ['Input', 'Output'].includes(row.connection ?? '')) return true
  return filters.includes('Advanced Configuration') && !row.quick && !row.user
}

interface Props {
  label: string
  rows: BatchRow[]
  online: boolean
  empty?: string
  selected?: string | null
  onSelect?: (name: string) => void
}

export function BatchParameters({ label, rows, online, empty, selected, onSelect }: Props): JSX.Element {
  const [choice, setChoice] = useState<string | null>(null)
  const [categorized, setCategorized] = useState(false)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [filterOpen, setFilterOpen] = useState(false)
  const [filters, setFilters] = useState<string[]>([...groups])
  const shown = rows.filter(r => batchRowVisible(r, filters, online))
    .sort((a, b) => a.name.localeCompare(b.name))
  const categories = categorized ? [...new Set(shown.map(r => r.category))].sort() : ['']
  const instanceColumn = rows.some(r => r.instance !== undefined)
  const columns = instanceColumn ? 5 : 4
  const select = (name: string): void => {
    setChoice(name)
    onSelect?.(name)
  }
  const renderRow = (r: BatchRow): JSX.Element => {
    const path = r.path ?? r.name
    const active = (selected === undefined ? choice : selected) === path
    return <tr key={path} data-param={path} aria-selected={active} tabIndex={0}
      className={(active ? 'on ' : '') + (r.user ? 'ps-user-param' : '')}
      title={r.description} onClick={() => select(path)} onDoubleClick={r.open}
      onKeyDown={e => { if (e.key === 'Enter') { select(path); r.open?.() } }}
      onContextMenu={r.menu && (e => { select(path); r.menu?.(e) })}>
      <td>{r.name}</td><td title={r.value}>{r.value}</td>
      <td>{r.connection ?? 'Internal'}</td><td>{r.type}</td>
      {instanceColumn && <td>{r.instance}</td>}
    </tr>
  }
  return <div className="cs7-params" aria-label="Parameter View">
    <button type="button" className="cs7-filterbar" aria-label="Filtered by"
      data-filtered-by title="Double-click to open Parameter Filtering"
      onDoubleClick={() => setFilterOpen(true)}
      onClick={e => { if (e.detail === 0) setFilterOpen(true) }}>
      <span>Filtered by:</span>
      {groups.map((g, i) => <i key={g} title={g} className={filters.includes(g) ? 'on' : ''}
        data-system={i === 3 || undefined} />)}
    </button>
    <div className="cs7-ptabs" role="tablist" aria-label="Parameter sort">
      {['Alphabetic', 'Categorized'].map((t, i) => <button key={t} type="button" role="tab"
        aria-selected={categorized === !!i} className={categorized === !!i ? 'on' : ''}
        onClick={() => setCategorized(!!i)}>{t}</button>)}
    </div>
    <div className="cs7-ptable">
      <table aria-label={label}>
        <thead><tr>
          <th>Parameter</th><th>{online ? 'On-line value' : 'Default'}</th>
          <th>Connection type</th><th>Parameter type</th>{instanceColumn && <th>Instance</th>}
        </tr></thead>
        <tbody>
          {categories.map(cat => cat ? [
            <tr className="cs7-pcat" key={'group:' + cat}>
              <td colSpan={columns}><button type="button" aria-expanded={!collapsed[cat]}
                onClick={() => setCollapsed(c => ({ ...c, [cat]: !c[cat] }))}>
                <span className="cs7-pcat-box">{collapsed[cat] ? '+' : '−'}</span>{cat}
              </button></td>
            </tr>,
            !collapsed[cat] && shown.filter(r => r.category === cat).map(renderRow)
          ] : shown.map(renderRow))}
          {!shown.length && <tr><td colSpan={columns} className="batch-empty">
            {rows.length ? 'No parameters match this filter.' : empty ?? 'No parameters.'}
          </td></tr>}
        </tbody>
      </table>
    </div>
    {filterOpen && <FilterDialog current={filters} onOk={setFilters}
      onClose={() => setFilterOpen(false)} />}
  </div>
}
