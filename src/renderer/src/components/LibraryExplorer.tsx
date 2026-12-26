import { useState, useLayoutEffect, useEffect, useRef } from 'react'
import { useUi } from '../ui/uiStore'
import { useStore } from '../engine/store'
import { type Result, useLibrary, type DownloadState, type DownloadReport, downloadState, instanceContents } from '../engine/libraryStore'
import { getParam, PARAM_TYPE_LABEL, formatParamValue, type ParamValue } from '../engine/classLibrary'
import { useNotices } from './AppNotices'
import { SimulatorDialog } from './SimulatorDialog'
import { LibraryParamDialog } from './LibraryParamDialog'
import { ContentsList, DvIcon } from './ExplorerControls'
import { fmt } from '../utils/format'
export { TreeRow, ContentsList, type ContentsRow } from './ExplorerControls'

const NOT_MODELED = 'Unavailable in this sandbox'
type Menu = { x: number; y: number; items: MenuItem[]; label: string }
type MenuItem = { label: string; onClick?: () => void; disabled?: string; separator?: boolean; danger?: boolean; submenu?: MenuItem[] }
export const alertResult = <T,>(r: Result<T>): r is { ok: true; value: T } => {
  if (!r.ok) {
    useNotices.getState().push(r.error)
  }
  return r.ok
}

export function useMenu(): [Menu | null, (m: Menu | null) => void] {
  const [menu, setMenu] = useState<Menu | null>(null)
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    // Close on a user wheel-scroll outside the menu (not on 'scroll': tree re-renders and scroll anchoring fire scroll events by themselves).
    const closeOnWheel = (e: WheelEvent): void => { if (!(e.target as HTMLElement | null)?.closest?.('.ctx-menu')) close() }
    window.addEventListener('wheel', closeOnWheel, true)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('wheel', closeOnWheel, true) }
  }, [menu])
  return [menu, setMenu]
}

export function ContextMenu({ menu, onClose }: { menu: Menu; onClose: () => void }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: menu.x, top: menu.y })
  const [flyout, setFlyout] = useState<{ index: number; left: number; top: number; parentLeft: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    setPos({ left: Math.max(4, Math.min(menu.x, window.innerWidth - width - 4)), top: Math.max(4, Math.min(menu.y, window.innerHeight - height - 4)) })
  }, [menu.x, menu.y])
  const openFlyout = (index: number, target: HTMLElement): void => {
    const r = target.getBoundingClientRect()
    setFlyout(f => (f?.index === index ? f : { index, left: r.right - 2, top: r.top - 4, parentLeft: r.left }))
  }
  const item = (it: MenuItem, key: number, onEnter?: () => void): JSX.Element =>
    <button key={key} role="menuitem" className={'ctx-item' + (it.danger ? ' danger' : '')} disabled={!!it.disabled} title={it.disabled}
      onMouseEnter={onEnter} onClick={() => { onClose(); it.onClick?.() }}>{it.label}</button>
  return <div ref={ref} className="ctx-menu lib-ctx-menu" role="menu" aria-label={`${menu.label} menu`} style={pos} onMouseDown={e => e.stopPropagation()}>
    <div className="ctx-label">{menu.label}</div>
    {menu.items.map((it, i) => it.separator ? <div key={i} className="ctx-sep" /> :
      it.submenu ? <button key={i} role="menuitem" aria-haspopup="menu" aria-expanded={flyout?.index === i}
        className={'ctx-item ctx-has-sub' + (flyout?.index === i ? ' open' : '')} disabled={!!it.disabled} title={it.disabled}
        onMouseEnter={e => openFlyout(i, e.currentTarget)} onClick={e => openFlyout(i, e.currentTarget)}>
        {it.label}<span className="ctx-arrow" aria-hidden>▸</span></button> :
      item(it, i, () => setFlyout(null)))}
    {flyout && menu.items[flyout.index]?.submenu && <Flyout key={flyout.index} {...flyout} label={menu.items[flyout.index].label}
      items={menu.items[flyout.index].submenu ?? []} render={item} />}
  </div>
}

/** A cascading submenu (Download ▸ ...); fixed so the scrolling parent menu does not clip it, flipped left at the screen edge. */
function Flyout({ left, top, parentLeft, label, items, render }: {
  left: number; top: number; parentLeft: number; label: string; items: MenuItem[]; render: (it: MenuItem, key: number) => JSX.Element
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left, top })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    setPos({ left: left + width > window.innerWidth - 4 ? Math.max(4, parentLeft - width + 2) : left, top: Math.max(4, Math.min(top, window.innerHeight - height - 4)) })
  }, [left, top, parentLeft])
  return <div ref={ref} className="ctx-menu lib-ctx-menu ctx-flyout" role="menu" aria-label={`${label} menu`} style={pos} onMouseDown={e => e.stopPropagation()}>
    {items.map((it, j) => it.separator ? <div key={j} className="ctx-sep" /> : render(it, j))}
  </div>
}

const sep: MenuItem = { label: '', separator: true }
const STATE_LABEL: Record<DownloadState, string> = {
  unassigned: 'Not assigned', 'not-downloaded': 'Not downloaded', pending: 'Download pending', current: 'Downloaded'
}

export function ControllerDownloadDialog({ controller, tag, onClose }: { controller: string; tag?: string; onClose: () => void }): JSX.Element {
  const lib = useLibrary()
  const [report, setReport] = useState<DownloadReport | null>(null)
  const tags = tag ? [tag] : Object.entries(lib.assignments).filter(([, c]) => c === controller).map(([t]) => t).sort()
  const go = (): void => {
    const r = tag ? lib.downloadModule(tag) : lib.downloadController(controller)
    if (alertResult(r)) setReport(r.value)
  }
  return <SimulatorDialog className="module-download-dialog lib-download-dialog" label={tag ? `Download ${tag}` : `Download Controller ${controller}`} onClose={onClose}>
    {!report ? <>
      <p>{tag ? `Download ${tag} to ${controller}?` : `Download the configuration of controller ${controller}? The following modules are assigned to it:`}</p>
      <div className="lib-download-list">
        {tags.length ? tags.map(t => <div key={t}><b>{t}</b> <span className="exp-sub">{lib.instances[t] ? STATE_LABEL[downloadState(lib, t)] : 'Configured'}</span></div>) :
          <i>No modules are assigned. Drag a Plant Area onto {controller} first.</i>}
      </div>
      <div className="traditional-channel-form">
        <button className="tbtn sm" onClick={go}>Download</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </> : <>
      <p role="status">Download of {report.target} completed: {report.downloaded.length} module(s) downloaded, 0 Error(s) and {report.warnings.length} Warning(s).</p>
      {report.warnings.length > 0 && <ul className="lib-download-warnings">{report.warnings.map(w => <li key={w}>⚠ {w}</li>)}</ul>}
      <p className="exp-hint">The configuration database already holds these values, so no upload is required.</p>
      <div className="traditional-channel-form"><button className="tbtn sm" onClick={onClose}>OK</button></div>
    </>}
  </SimulatorDialog>
}
export function InstanceContents({ tag }: { tag: string }): JSX.Element {
  const lib = useLibrary()
  const module = useStore(s => s.modules[tag])
  const openClassStudio = useUi(s => s.openClassStudio)
  const openFaceplate = useUi(s => s.openFaceplate)
  const openModuleDisplay = useUi(s => s.openModuleDisplay)
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [menu, setMenu] = useMenu()
  const [downloading, setDownloading] = useState(false)
  const inst = lib.instances[tag]
  const cls = inst && lib.classes[inst.className]
  if (!inst || !cls) return <div className="exp-empty">{tag} is not a class-based module.</div>
  const rows = instanceContents(tag)
  const state = downloadState(lib, tag)
  const controller = lib.assignments[tag]
  const def = editing ? getParam(cls.definition, editing) : undefined

  const rowMenu = (path: string, name: string) => (e: React.MouseEvent): void => { setSelected(path); setMenu({ x: e.clientX, y: e.clientY, label: name, items: [
    { label: 'Explore', disabled: 'Parameters have no contents' },
    sep, { label: 'Print', disabled: NOT_MODELED }, { label: 'Export', disabled: NOT_MODELED },
    sep, { label: 'Cut', disabled: NOT_MODELED }, { label: 'Copy', disabled: NOT_MODELED }, { label: 'Paste', disabled: NOT_MODELED },
    sep, { label: 'Delete', disabled: 'Class parameters cannot be deleted from an instance' }, { label: 'Rename', disabled: 'Class parameters cannot be renamed on an instance' },
    sep, { label: "What's this?", onClick: () => window.alert('Only parameters whose class property "Allow instance value to be configured" is checked (and external references) appear here. Open Properties and uncheck "Use default value from library object" to give this module its own value.') },
    sep, { label: 'Properties', onClick: () => setEditing(path) }
  ] }) }

  return <div className="dvx-contents" data-instance={tag}>
    <div className="dvx-actions">
      <button className="tbtn sm" onClick={() => openClassStudio(cls.name, tag)}>Open with Control Studio</button>
      <button className="tbtn sm" onClick={() => openFaceplate(tag)}>Faceplate</button>
      <button className="tbtn sm" disabled={!controller} onClick={() => setDownloading(true)}>Download...</button>
      <button className="tbtn sm" disabled={!module?.primaryDisplay} onClick={() => openModuleDisplay(tag, 'primary')}>Primary display</button>
    </div>
    {lib.drafts[cls.name] && <div className="sp-note" role="note" data-unsaved-class={cls.name}>
      Class {cls.name} has unsaved changes in Control Studio. {tag} follows the saved class: open {cls.name} with Control Studio and
      use File → Save (Ctrl+S) to apply them here (for example a parameter marked "Allow instance value to be configured").
      <button className="tbtn sm" style={{ marginLeft: 8 }} onClick={() => openClassStudio(cls.name)}>Open {cls.name}</button>
    </div>}
    <ContentsList rows={rows.map(r => ({ key: r.path, icon: <DvIcon kind="folder" />, name: r.name, type: PARAM_TYPE_LABEL[getParam(cls.definition, r.path)!.type],
      data: { 'data-param': r.name, 'aria-selected': String(selected === r.path) }, selected: selected === r.path,
      onClick: () => setSelected(r.path), onOpen: () => setEditing(r.path), onContextMenu: rowMenu(r.path, r.name) }))}
      extraColumn={{ title: 'Value', value: r => { const row = rows.find(x => x.path === r.key)!
        return <span className={row.overridden ? 'dvx-override' : undefined}>{formatParamValue(getParam(cls.definition, row.path)!, row.value as ParamValue)}{row.overridden ? '' : ' (default)'}</span> } }} />
    <table className="exp-props-table lib-instance-summary"><tbody>
      <tr><td className="k">Class</td><td className="v">{cls.name} ({inst.area})</td></tr>
      <tr><td className="k">Controller</td><td className="v">{controller ?? 'Not assigned — drag the area onto a controller'}</td></tr>
      <tr><td className="k">Download state</td><td className="v" data-download-state={state}>{STATE_LABEL[state]}</td></tr>
      <tr><td className="k">PV</td><td className="v">{module?.type === 'AI' ? `${module.pvBad ? 'Bad' : fmt(module.pv, module.decimals)} ${module.unit}` : '—'}</td></tr>
      <tr><td className="k">Status</td><td className="v">{module?.type === 'AI' ? module.statusText : ''}</td></tr>
    </tbody></table>    {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    {editing && def && <LibraryParamDialog key={editing} title={editing.replace('/', '$')} name={editing.replace('/', '$')} def={def} mode="instance"
      value={editing in inst.overrides ? inst.overrides[editing] : def.value} classValue={def.value} flag={!(editing in inst.overrides)}
      onOk={r => { const res = useLibrary.getState().setOverride(tag, editing, r.flag ? null : r.value); return res.ok ? null : res.error }}
      onClose={() => setEditing(null)} />}
    {downloading && controller && <ControllerDownloadDialog controller={controller} tag={tag} onClose={() => setDownloading(false)} />}
  </div>
}

export { DvIcon } from './ExplorerControls'
export type LibrarySelection = { kind: 'fieldbus' | 'serial'; id: string; label: string }
