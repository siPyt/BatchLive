import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
// Explorer controls adapted from BatchLiveTrainer. The sandbox supplies every node and action.
export type DvIconKind = 'database' | 'library' | 'sysconfig' | 'recipes' | 'setup' | 'strategies' | 'area' | 'unassignedio' | 'network' | 'decom' | 'ctlnet' | 'controller' | 'workstation' | 'folder' | 'item'
export function DvIcon({ kind }: { kind: DvIconKind }): JSX.Element {
  return <svg width={16} height={16} viewBox="0 0 16 16" className="lib-ico" aria-hidden data-dv-icon={kind}>
    {kind === 'database' && <><path d="M1,6 L8,2 L15,6 V14 H1 Z" fill="#c9cdd4" stroke="#5a5f68" /><rect x={3} y={8} width={3} height={6} fill="#b5413a" /><rect x={7} y={8} width={2} height={6} fill="#4f7cc4" /><rect x={10} y={8} width={3} height={6} fill="#6a9e48" /></>}
    {kind === 'library' && <><rect x={2} y={2} width={12} height={12} fill="#3d4148" /><rect x={4} y={4} width={2} height={8} fill="#c9cdd4" /><rect x={7} y={4} width={2} height={8} fill="#9aa1ab" /><rect x={10} y={4} width={2} height={8} fill="#c9cdd4" /></>}
    {kind === 'sysconfig' && <><rect x={1} y={2} width={9} height={11} fill="#4f6fa8" stroke="#283c63" /><rect x={8} y={5} width={7} height={9} fill="#9fb0c8" stroke="#3a4a66" /><rect x={3} y={4} width={5} height={2} fill="#c9d6ec" /></>}
    {kind === 'recipes' && <path d="M3,3 H12 Q14,3 14,5 V13 H5 Q3,13 3,11 Z" fill="#b8874a" stroke="#6c4a1f" />}
    {kind === 'setup' && <><circle cx={8} cy={8} r={5} fill="#7d838c" stroke="#3f444b" /><circle cx={8} cy={8} r={2} fill="#e3e6ea" /></>}
    {kind === 'strategies' && <><circle cx={5} cy={10} r={3.2} fill="#d7b52a" stroke="#806a12" /><circle cx={11} cy={10} r={3.2} fill="#5d9b39" stroke="#356e24" /><circle cx={8} cy={5} r={3.2} fill="#c0452f" stroke="#783721" /></>}
    {kind === 'area' && <><path d="M1,14 V7 L5,9 V7 L9,9 V4 H12 V14 Z" fill="#8a9099" stroke="#3f444b" /><rect x={10} y={2} width={2} height={3} fill="#5a5f68" /></>}
    {kind === 'unassignedio' && <><rect x={4} y={2} width={8} height={12} fill="#f1e6c2" stroke="#7a6a3a" /><path d="M6,6 H10 M6,9 H10" stroke="#7a6a3a" /></>}
    {kind === 'network' && <><rect x={1} y={2} width={6} height={5} fill="#4f6fa8" /><rect x={9} y={2} width={6} height={5} fill="#5d9b39" /><rect x={5} y={10} width={6} height={5} fill="#4f6fa8" /><path d="M4,7 V9 H12 V7 M8,9 V10" stroke="#3f444b" fill="none" /></>}
    {kind === 'decom' && <><rect x={3} y={2} width={10} height={12} fill="#6d6250" stroke="#3f3626" /><rect x={5} y={4} width={6} height={2} fill="#d8c27a" /></>}
    {kind === 'ctlnet' && <><rect x={2} y={2} width={12} height={12} fill="none" stroke="#2f5ca8" strokeDasharray="2 1" /><rect x={5} y={5} width={6} height={6} fill="#2f5ca8" /></>}
    {kind === 'controller' && <><rect x={2} y={2} width={12} height={12} fill="#e5c22b" stroke="#6e5a0b" /><text x={8} y={12} textAnchor="middle" fontSize={10} fontWeight={800} fill="#3f3626">C</text></>}
    {kind === 'workstation' && <><rect x={2} y={2} width={12} height={9} fill="#3f9b45" stroke="#1f5a23" /><rect x={5} y={12} width={6} height={2} fill="#3f444b" /></>}
    {kind === 'folder' && <path d="M1,4 H6 L7.5,6 H15 V14 H1 Z" fill="#e4c45b" stroke="#7b6a35" strokeWidth={0.7} />}
    {kind === 'item' && <rect x={3} y={3} width={10} height={10} fill="#fff" stroke="#5a5f68" />}
  </svg>
}
export function TreeRow({ depth, open, onToggle, selected, icon, label, sub, pending, onClick, onDoubleClick, onContextMenu, onKeyDown, drag, drop, dataAttr, children }: {
  depth: number; open?: boolean; onToggle?: () => void; selected?: boolean; icon: ReactNode; label: ReactNode; sub?: string
  pending?: ReactNode
  onClick?: () => void; onDoubleClick?: () => void; onContextMenu?: (e: React.MouseEvent) => void; onKeyDown?: (e: React.KeyboardEvent) => void
  drag?: { type: string; value: string }; drop?: { accepts: string[]; onDrop: (type: string, value: string) => void }
  dataAttr?: Record<string, unknown>; children?: ReactNode
}): JSX.Element {
  const [over, setOver] = useState(false)
  const accepts = (e: DragEvent): string | undefined => drop?.accepts.find(t => e.dataTransfer.types.includes(t))
  return <>
    <div className={'tv-row exp-node lib-node' + (depth === 0 ? ' d0' : '') + (onToggle ? '' : ' leaf') + (selected ? ' sel' : '') + (over ? ' drop-over' : '')}
      style={{ '--d': depth } as React.CSSProperties} title={sub}
      {...dataAttr}
      role="treeitem" aria-selected={!!selected} aria-level={depth + 1}
      aria-expanded={onToggle ? !!open : undefined} tabIndex={selected ? 0 : -1}
      draggable={!!drag}
      onDragStart={drag ? e => { e.dataTransfer.setData(drag.type, drag.value); e.dataTransfer.setData('text/plain', drag.value); e.dataTransfer.effectAllowed = 'copyMove' } : undefined}
      onDragOver={drop ? e => { if (accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } } : undefined}
      onDragLeave={drop ? () => setOver(false) : undefined}
      onDrop={drop ? e => { const t = accepts(e); setOver(false); if (t) { e.preventDefault(); drop.onDrop(t, e.dataTransfer.getData(t)) } } : undefined}
      onClick={onClick} onDoubleClick={onDoubleClick ?? onToggle} onKeyDown={onKeyDown}
      onContextMenu={onContextMenu ? e => { e.preventDefault(); onContextMenu(e) } : undefined}>
      <span className="tv-box exp-caret" onClick={e => { e.stopPropagation(); onToggle?.() }}>{onToggle ? (open ? '−' : '+') : ''}</span>
      {pending}
      <span className="tv-icon">{icon}</span>
      <span className="tv-label">{label}</span>
    </div>
    {open && children}
  </>
}
export interface ContentsRow {
  key: string; icon: ReactNode; name: string; type: string
  nameEditor?: ReactNode
  drag?: { type: string; value: string }; onOpen?: () => void; onClick?: () => void; onContextMenu?: (e: React.MouseEvent) => void
  data?: Record<string, string>; selected?: boolean
}

/** Right-hand "Contents of" pane in Details view: Name / Type columns, as in Exploring DeltaV. */
export function ContentsList({ rows, empty, extraColumn }: { rows: ContentsRow[]; empty?: ReactNode; extraColumn?: { title: string; value: (r: ContentsRow) => ReactNode } }): JSX.Element {
  const [pickedSet, setPickedSet] = useState<string[]>([])
  const lastClickedRef = useRef<string | null>(null)

  const handleRowClick = (e: React.MouseEvent, r: ContentsRow): void => {
    if (e.ctrlKey || e.metaKey) {
      setPickedSet(prev => (prev.includes(r.key) ? prev.filter(k => k !== r.key) : [...prev, r.key]))
      lastClickedRef.current = r.key
    } else if (e.shiftKey && lastClickedRef.current) {
      const idxA = rows.findIndex(x => x.key === lastClickedRef.current)
      const idxB = rows.findIndex(x => x.key === r.key)
      if (idxA !== -1 && idxB !== -1) {
        const [lo, hi] = idxA <= idxB ? [idxA, idxB] : [idxB, idxA]
        setPickedSet(rows.slice(lo, hi + 1).map(x => x.key))
      } else {
        setPickedSet([r.key])
      }
    } else {
      setPickedSet([r.key])
      lastClickedRef.current = r.key
    }
    r.onClick?.()
  }

  return <table className="dvx-details" role="grid">
    <thead><tr><th>Name</th><th>Type</th>{extraColumn && <th>{extraColumn.title}</th>}</tr></thead>
    <tbody>
      {rows.map(r => {
        const isSel = r.selected ?? pickedSet.includes(r.key)
        return <tr key={r.key} className={isSel ? 'sel' : undefined} draggable={!!r.drag} {...r.data}
          onDragStart={r.drag ? e => {
            const multiValues = pickedSet.includes(r.key) && pickedSet.length > 1
              ? rows.filter(x => pickedSet.includes(x.key) && x.drag?.type === r.drag!.type).map(x => x.drag!.value)
              : [r.drag!.value]
            const payload = multiValues.join(',')
            e.dataTransfer.setData(r.drag!.type, payload)
            e.dataTransfer.setData('text/plain', payload)
          } : undefined}
          tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') r.onOpen?.() }}
          onClick={e => handleRowClick(e, r)} onDoubleClick={r.onOpen}
          onContextMenu={e => { if (!pickedSet.includes(r.key)) setPickedSet([r.key]); if (r.onContextMenu) { e.preventDefault(); r.onContextMenu(e) } }}>
          <td><span className="dvx-name">{r.icon}{r.nameEditor ?? <span>{r.name}</span>}</span></td><td>{r.type}</td>
          {extraColumn && <td>{extraColumn.value(r)}</td>}
        </tr>
      })}
      {!rows.length && empty && <tr><td colSpan={extraColumn ? 3 : 2} className="dvx-empty">{empty}</td></tr>}
    </tbody>
  </table>
}
type DvMenuItem = { label: string; onClick?: () => void; disabled?: string; separator?: boolean; submenu?: DvMenuItem[] }

export function DvMenuBar({ menus }: { menus: { label: string; items: DvMenuItem[] }[] }): JSX.Element {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [openSub, setOpenSub] = useState<number | null>(null)
  useEffect(() => {
    if (!openMenu) {
      setOpenSub(null)
      return
    }
    const close = (): void => { setOpenMenu(null); setOpenSub(null) }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [openMenu])
  return <div className="dvx-menubar" role="menubar" onMouseDown={e => e.stopPropagation()}>
    {menus.map(m => <div key={m.label} className="dvx-menu">
      <button role="menuitem" className={'dvx-menu-btn' + (openMenu === m.label ? ' open' : '')}
        onClick={() => { setOpenMenu(v => (v === m.label ? null : m.label)); setOpenSub(null) }}
        onMouseEnter={() => setOpenMenu(v => { if (v && v !== m.label) setOpenSub(null); return v ? m.label : v })}>
        <u>{m.label[0]}</u>{m.label.slice(1)}
      </button>
      {openMenu === m.label && <div className="ctx-menu dvx-dropdown" role="menu" aria-label={`${m.label} menu`}>
        {m.items.map((item, idx) => item.separator ? (
          <div key={`sep-${idx}`} className="ctx-sep" />
        ) : item.submenu ? (
          <div key={item.label} style={{ position: 'relative' }} onMouseEnter={() => setOpenSub(idx)}>
            <button
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openSub === idx}
              className={'ctx-item ctx-has-sub' + (openSub === idx ? ' open' : '')}
              disabled={!!item.disabled}
              title={item.disabled}
              onClick={() => setOpenSub(s => (s === idx ? null : idx))}
            >
              {item.label}<span className="ctx-arrow" aria-hidden>▸</span>
            </button>
            {openSub === idx && (
              <div
                className="ctx-menu"
                role="menu"
                aria-label={`${item.label} submenu`}
                style={{ position: 'absolute', left: '100%', top: 0, minWidth: 205, zIndex: 80 }}
              >
                {item.submenu.map((sub, sIdx) => sub.separator ? (
                  <div key={`ssep-${sIdx}`} className="ctx-sep" />
                ) : (
                  <button
                    key={sub.label}
                    role="menuitem"
                    className="ctx-item"
                    disabled={!!sub.disabled}
                    title={sub.disabled}
                    onClick={() => { setOpenMenu(null); setOpenSub(null); sub.onClick?.() }}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <button key={item.label} role="menuitem" className="ctx-item" disabled={!!item.disabled} title={item.disabled}
            onMouseEnter={() => setOpenSub(null)}
            onClick={() => { setOpenMenu(null); setOpenSub(null); item.onClick?.() }}>{item.label}</button>
        ))}
      </div>}
    </div>)}
  </div>
}

type ToolIcon = 'newArea' | 'newModule' | 'newEm' | 'cut' | 'copy' | 'paste' | 'delete' | 'large' | 'small' | 'list' | 'details' | 'lockKey' | 'ioConfig' | 'find'

export function DvToolButton({ label, tooltip, icon, onClick, disabled, pressed }: { label: string; tooltip?: string; icon: ToolIcon; onClick?: () => void; disabled?: boolean; pressed?: boolean }): JSX.Element {
  const balls = (star: string): JSX.Element => <>
    <circle cx={8} cy={5} r={3} fill="#c0452f" /><circle cx={4.5} cy={11} r={3} fill="#5d9b39" /><circle cx={11.5} cy={11} r={3} fill="#34338c" />
    <path d="M13,1 L14,3 L16,3.4 L14.5,4.8 L15,7 L13,6 L11,7 L11.5,4.8 L10,3.4 L12,3 Z" fill={star} stroke="#7a6a12" strokeWidth={0.5} />
  </>
  return <button className={'dvx-tool' + (pressed ? ' pressed' : '')} title={tooltip ?? label} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden>
      {icon === 'newArea' && <><path d="M1,15 V9 L4,10.5 V9 L7,10.5 V6 H9 V15 Z" fill="#8a9099" stroke="#3f444b" strokeWidth={0.6} /><path d="M13,1 L14,3 L16,3.4 L14.5,4.8 L15,7 L13,6 L11,7 L11.5,4.8 L10,3.4 L12,3 Z" fill="#f2d33a" stroke="#7a6a12" strokeWidth={0.5} /></>}
      {icon === 'newModule' && balls('#f2d33a')}
      {icon === 'newEm' && <><rect x={0.5} y={1.5} width={13} height={13} fill="none" stroke="#5a5f68" />{balls('#f2d33a')}</>}
      {icon === 'cut' && <path d="M4,2 L10,12 M12,2 L6,12 M5,13 a2,2 0 1 0 0.1,0 M11,13 a2,2 0 1 0 0.1,0" stroke="#3f444b" fill="none" strokeWidth={1.2} />}
      {icon === 'copy' && <><rect x={2} y={2} width={8} height={10} fill="#fff" stroke="#3f444b" /><rect x={6} y={5} width={8} height={10} fill="#fff" stroke="#3f444b" /></>}
      {icon === 'paste' && <><rect x={3} y={3} width={10} height={12} fill="#c9a76a" stroke="#6c4a1f" /><rect x={6} y={1} width={4} height={3} fill="#9aa1ab" /><rect x={7} y={7} width={7} height={8} fill="#fff" stroke="#3f444b" /></>}
      {icon === 'delete' && <path d="M3,3 L13,13 M13,3 L3,13" stroke="#1b1f24" strokeWidth={2.2} />}
      {icon === 'large' && <><rect x={1} y={1} width={6} height={6} fill="#4f6fa8" /><rect x={9} y={1} width={6} height={6} fill="#4f6fa8" /><rect x={1} y={9} width={6} height={6} fill="#4f6fa8" /><rect x={9} y={9} width={6} height={6} fill="#4f6fa8" /></>}
      {icon === 'small' && <>{[1, 6, 11].map(y => <g key={y}><rect x={1} y={y} width={4} height={4} fill="#4f6fa8" /><rect x={9} y={y} width={4} height={4} fill="#4f6fa8" /></g>)}</>}
      {icon === 'list' && <>{[2, 7, 12].map(y => <g key={y}><rect x={1} y={y} width={3} height={3} fill="#4f6fa8" /><path d={`M6,${y + 1.5} H15`} stroke="#3f444b" /></g>)}</>}
      {icon === 'details' && <><rect x={1} y={1} width={14} height={14} fill="#fff" stroke="#3f444b" /><path d="M1,5 H15 M1,9 H15 M1,13 H15 M6,1 V15" stroke="#3f444b" strokeWidth={0.8} /></>}
      {icon === 'lockKey' && <><rect x={2} y={7} width={8} height={7} fill="#c9a43a" stroke="#6e5a0b" /><path d="M4,7 V5 a2,2 0 0 1 4,0 V7" fill="none" stroke="#3f444b" strokeWidth={1.2} /><circle cx={12} cy={4} r={2.2} fill="#d9d9d9" stroke="#3f444b" /><path d="M12,6 V12 M12,9 H14 M12,11 H14" stroke="#3f444b" /></>}
      {icon === 'ioConfig' && <><rect x={1} y={1.5} width={14} height={13} fill="#ffffff" stroke="#1e3a8a" strokeWidth={1} /><rect x={1} y={1.5} width={14} height={3.2} fill="#2563eb" /><path d="M1,8 H15 M1,11.2 H15 M5.5,4.7 V14.5 M10.5,4.7 V14.5" stroke="#64748b" strokeWidth={0.8} /><circle cx={3.2} cy={6.4} r={1} fill="#16a34a" /><circle cx={3.2} cy={9.6} r={1} fill="#16a34a" /></>}
      {icon === 'find' && <><circle cx={6.5} cy={6.5} r={4.5} fill="#eef6ff" stroke="#1e3a8a" strokeWidth={1.5} /><path d="M10,10 L14.5,14.5" stroke="#1e3a8a" strokeWidth={2} /></>}
    </svg>
  </button>
}
