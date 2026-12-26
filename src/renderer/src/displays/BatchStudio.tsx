import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Cs7AlarmsResizer, Cs7HierResizer, Cs7HierTreeResizer, Cs7LayoutProvider,
  Cs7LeftResizer, Cs7Main, Cs7PaletteResizer, useCs7Layout
} from '../components/PaneResizer'
import { RibbonGlyph } from '../components/StudioRibbonIcons'
import { askConfirm } from '../components/AppNotices'
import { useUi } from '../ui/uiStore'
import { RBtn, RGroup, type Cs7Tab } from './BatchRibbon'

// must use the owning class, phase or module store, including its own close reminder.
const initialPanes = {
  hier: true, params: true, palette: true, alarms: true, status: true, grid: false
}

export function useBatchView() {
  const [panes, setPanes] = useState(initialPanes)
  const [zoom, setZoom] = useState(1)
  return {
    panes, zoom,
    toggle: (key: keyof typeof panes) => setPanes(p => ({ ...p, [key]: !p[key] })),
    show: (key: keyof typeof panes) => setPanes(p => ({ ...p, [key]: true })),
    reset: () => setPanes(initialPanes),
    setZoom: (z: number) => setZoom(Math.max(0.5, Math.min(2, Math.round(z * 100) / 100)))
  }
}

export interface BatchWorkspace {
  view: ReturnType<typeof useBatchView>
  tree: ReactNode
  contents: ReactNode
  parameters: ReactNode
  diagram: ReactNode
  palette?: ReactNode
  lower?: ReactNode
  actions?: boolean
  resetDiagram?: () => void
  status: ReactNode
}

interface StudioProps extends BatchWorkspace {
  className?: string
  data?: Record<string, string | undefined>
  title: string
  detail?: ReactNode
  home: ReactNode
  online?: ReactNode
  selection?: string
  notice?: ReactNode
  onNew?: () => void
  onUndo?: () => void
  onRedo?: () => void
  onSave?: () => void
  onDiscard?: () => void
  onProperties?: () => void
  onDownload?: () => void
  onClose: () => void
  children?: ReactNode
}

function ResetLayout({ view }: Pick<StudioProps, 'view'>): JSX.Element {
  const layout = useCs7Layout()
  return <RBtn glyph="reset" label="Reset Layout" onClick={() => {
    layout?.resetAllPanes()
    view.reset()
  }} />
}

function StudioFile({ onNew, onSave, onDownload, onProperties, onDiscard, onClose }:
  StudioProps): JSX.Element {
  const [open, setOpen] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: MouseEvent): void => {
      if (!host.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpen(false)
        host.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const item = (label: string, run?: () => void): JSX.Element =>
    <button type="button" role="menuitem" className="ctx-item" disabled={!run}
      onClick={() => { setOpen(false); run?.() }}>{label}</button>
  return <div className="batch-file" ref={host}>
    <button type="button" className="cs7-file" aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(v => !v)}>File</button>
    {open && <div className="ctx-menu" role="menu" aria-label="Control Studio File menu">
      {onNew && item('New...', onNew)}
      {item('Save', onSave)}
      {onDiscard && item('Discard Changes', onSave && (() => {
        void askConfirm('Discard unsaved changes?').then(ok => { if (ok) onDiscard() })
      }))}
      {onDownload && item('Download...', onDownload)}
      {onProperties && item('Properties...', onProperties)}
      <div className="ctx-sep" />
      {item('Close', onClose)}
    </div>}
  </div>
}

export function BatchStudio(props: StudioProps): JSX.Element {
  const { view, title, detail, onSave, onDownload, home, online, selection, tree, contents,
    parameters, diagram, palette, lower, actions, status, notice, children } = props
  const { panes, toggle, zoom, setZoom } = view
  const [tab, setTab] = useState<Cs7Tab>('Home')
  const [collapsed, setCollapsed] = useState(false)
  const current = tab === 'On-Line' && !online ? 'Home' : tab
  const tabs: Cs7Tab[] = ['Home', 'Diagram', 'View']
  if (online) tabs.unshift('On-Line')
  const zoomIn = (): void => setZoom(zoom + 0.1)
  const zoomOut = (): void => setZoom(zoom - 0.1)
  const root = useRef<HTMLDivElement>(null)
  const page = props.data?.['data-composite'] ?? props.data?.['data-command-block']
  const fitWidth = (): void => {
    const canvas = root.current?.querySelector('.cs7-diagram')
    const diagramWidth = Number(canvas?.querySelector<HTMLElement>('[data-diagram-width]')?.dataset.diagramWidth)
    if (canvas && diagramWidth > 0) {
      setZoom((canvas.clientWidth - 18) / diagramWidth)
      return
    }
    const svg = canvas?.querySelector<SVGSVGElement>('.cs-diagram, .fbd-canvas-svg')
    if (svg && canvas && svg.viewBox.baseVal.width) {
      setZoom((canvas.clientWidth - 24) / svg.viewBox.baseVal.width)
    } else setZoom(1)
  }

  // Reveal offscreen selections within the diagram only. Using scrollIntoView on a
  // chart inside a floating window can also move the surrounding station.
  useEffect(() => {
    const canvas = root.current?.querySelector('.cs7-diagram')
    if (!canvas || !canvas.clientWidth) return
    const item = canvas.querySelector('.ps-step.sel, .ps-trans.sel, .cs-block.sel, .cs-special.sel')
      ?? canvas.querySelector('.ps-step.live, .ps-step, .ps-state-diagram')
    if (!item) return
    const box = item.getBoundingClientRect()
    const pane = canvas.getBoundingClientRect()
    if (box.left < pane.left || box.right > pane.right) {
      canvas.scrollLeft += box.left - pane.left + (box.width - pane.width) / 2
    }
    if (selection && (box.top < pane.top || box.bottom > pane.bottom)) {
      canvas.scrollTop += box.top - pane.top + (box.height - pane.height) / 2
    }
  }, [page, selection, zoom])
  useEffect(() => {
    const canvas = root.current?.querySelector('.cs7-diagram')
    if (canvas) canvas.scrollTop = 0
  }, [page])
  const bottomLabel = actions ? 'Action View' : 'Alarm View'
  useEffect(() => {
    const save = (e: KeyboardEvent): void => {
      if (useUi.getState().display !== 'studio' || !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== 's') return
      e.preventDefault()
      if (!document.querySelector('dialog[open]')) onSave?.()
    }
    window.addEventListener('keydown', save)
    return () => window.removeEventListener('keydown', save)
  }, [onSave])
  useEffect(() => {
    const shortcut = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || useUi.getState().display !== 'studio') return
      if ((e.target as Element)?.closest?.('input,textarea,select,[contenteditable],dialog') || document.querySelector('dialog[open]')) return
      const key = e.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      e.preventDefault()
      if (key === 'y' || e.shiftKey) props.onRedo?.()
      else props.onUndo?.()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [props.onUndo, props.onRedo])
  const visibility = [
    !panes.hier && 'hide-hier', !panes.params && 'hide-params',
    !panes.palette && 'hide-palette', !panes.alarms && 'hide-alarms', panes.grid && 'show-grid'
  ].filter(Boolean).join(' ')

  return <Cs7LayoutProvider storagePrefix="batchlive.studio" defaultLeftWidth={330}
    defaultHierTreeWidth={154} defaultHierHeight={158} defaultPaletteWidth={220}
    defaultAlarmsHeight={128}>
    <div className={`display studio cs7 batch-studio ${props.className ?? ''} ${visibility}`}
      ref={root} {...props.data}>
      <div className="cs7-titlebar">
        <div className="cs7-qat" role="toolbar" aria-label="Quick access">
          <span className="cs7-appicon" aria-hidden="true"><i /><i /><i /></span>
          <button type="button" title="Save (Ctrl+S)" aria-label="Save" disabled={!onSave}
            onClick={onSave}><RibbonGlyph name="save" size={14} /></button>
          <button type="button" disabled={!props.onUndo} onClick={props.onUndo} aria-label="Undo"><RibbonGlyph name="undo" size={14} /></button>
          <button type="button" disabled={!props.onRedo} onClick={props.onRedo} aria-label="Redo"><RibbonGlyph name="redo" size={14} /></button>
          <button type="button" title="Download" aria-label="Quick Download" disabled={!onDownload}
            onClick={onDownload}><RibbonGlyph name="download" size={14} /></button>
        </div>
        <div className="cs7-title" data-cs7-title title={title}>{title}</div>
        <div className="batch-detail">{detail}</div>
      </div>
      {notice}
      <div className="cs7-tabs" role="tablist">
        <StudioFile {...props} />
        {tabs.map(t => <button type="button" key={t} role="tab" aria-selected={current === t}
          className={current === t ? 'on' : ''}
          onClick={() => { setTab(t); setCollapsed(false) }}
          onDoubleClick={() => setCollapsed(true)}>{t}</button>)}
        <button type="button" className="cs7-ribbon-toggle" onClick={() => setCollapsed(c => !c)}
          aria-label={collapsed ? 'Expand the ribbon' : 'Collapse the ribbon'}>
          {collapsed ? '⌄' : '⌃'}
        </button>
        <span className="cs7-help" aria-hidden="true">?</span>
      </div>
      {!collapsed && <div className="cs7-ribbon" role="toolbar" aria-label={current + ' ribbon'}>
        {current === 'Home' && home}
        {current === 'On-Line' && online}
        {current === 'Diagram' && <>
          <RGroup label="Layout">
            {props.resetDiagram && <RBtn glyph="reset" label="Reset Diagram" onClick={props.resetDiagram} />}
            <RBtn glyph="logic" label="Show Grid" active={panes.grid} onClick={() => toggle('grid')} />
          </RGroup>
        </>}
        {current === 'View' && <RGroup label="Show/Hide">
          <RBtn glyph="hierarchy" label="Hierarchy View" active={panes.hier} onClick={() => toggle('hier')} />
          <RBtn glyph="parameters" label="Parameter View" active={panes.params} onClick={() => toggle('params')} />
          {palette && <RBtn glyph="palette" label="Palette" active={panes.palette} onClick={() => toggle('palette')} />}
          {lower && <RBtn glyph={actions ? 'stateItem' : 'alarm'} label={bottomLabel}
            active={panes.alarms} onClick={() => toggle('alarms')} />}
          <RBtn glyph="generic" label="Status Bar" active={panes.status} onClick={() => toggle('status')} />
          <RBtn glyph="logic" label="Grid" active={panes.grid} onClick={() => toggle('grid')} />
          <ResetLayout view={view} />
        </RGroup>}
        {(current === 'Diagram' || current === 'View') && <RGroup label="Zoom">
          <RBtn glyph="zoomIn" label="Zoom In" onClick={zoomIn} />
          <RBtn glyph="zoomOut" label="Zoom Out" onClick={zoomOut} />
          <RBtn glyph="zoomOut" label="Fit Width" onClick={fitWidth} />
          <RBtn glyph="reset" label="100%" onClick={() => setZoom(1)} />
        </RGroup>}
      </div>}
      <Cs7Main>
        <div className="cs7-left">
          <div className="cs7-hier" aria-label="Hierarchy View">
            <div className="cs7-hier-tree">{tree}</div>
            <Cs7HierTreeResizer />
            <div className="cs7-hier-list">{contents}</div>
          </div>
          <Cs7HierResizer />
          {parameters}
        </div>
        <Cs7LeftResizer />
        <div className="cs7-right">
          <div className="cs7-upper">
            {diagram}
            {palette && <>
              <Cs7PaletteResizer />
              <div className="cs7-palette" aria-label="Palette">{palette}</div>
            </>}
          </div>
          {lower && <>
            <Cs7AlarmsResizer label={'Resize ' + bottomLabel} />
            <div className="cs7-alarms" aria-label={bottomLabel}>{lower}</div>
          </>}
        </div>
      </Cs7Main>
      {panes.status && <div className="cs7-status">
        <span>Press F1 for Help.</span>
        <div className="cs7-status-r">{status}</div>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Zoom out" onClick={zoomOut}>−</button>
        <input type="range" aria-label="Zoom" min={50} max={200} step={1}
          value={Math.round(zoom * 100)} onChange={e => setZoom(+e.target.value / 100)} />
        <button type="button" aria-label="Zoom in" onClick={zoomIn}>+</button>
      </div>}
      {children}
    </div>
  </Cs7LayoutProvider>
}
