import { askValue } from '../components/AppNotices'
import { useDraftHistory } from '../ui/useDraftHistory'
import { useEffect, useRef, useState } from 'react'
import { useUi } from '../ui/uiStore'
import { useStore } from '../engine/store'
import { useLibrary, downloadState, instanceDefinition } from '../engine/libraryStore'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { LibraryParamDialog, type ParamDialogResult } from '../components/LibraryParamDialog'
import { ContextMenu, ControllerDownloadDialog, alertResult } from '../components/LibraryExplorer'
import { ModuleIcon } from '../components/EngineeringIcons'
import { BatchStudio, useBatchView } from './BatchStudio'
import { BatchParameters, type BatchRow } from './BatchParameters'
import { RBtn as Btn, RGroup as Group, RStack as Stack, PaletteHead, BlockIcon } from './BatchRibbon'
import {
  BLOCK_PINS, PARAM_TYPE_LABEL, defaultSpecialName, explorerName, formatParamValue, getParam, instanceConfigurable,
  type ModuleDefinition, type ParamDef, type Wire
} from '../engine/classLibrary'
import { isValidDeltaVTag } from '../engine/naming'
import type { AlarmPriority } from '../engine/types'
import { fmt } from '../utils/format'
import { confirmCloseStudio } from '../components/StudioSaveReminder'

// Hierarchy / Diagram / Palette / Parameter / Alarm panes and status bar as BatchLive's Control Studio
// (site photos IMG_0640-0646, IMG_0620). Opened on a class-based module it is read-only except for
// parameters marked "Allow instance value to be configured".

const DRAG_PALETTE = 'application/x-bl-palette'
const BLOCK_W = 150
const BLOCK_H = 86
const PARAM_W = 120
const PARAM_H = 24
/** Keep diagram items inside the drawn canvas (a drop beside it, or an older off-canvas position, stays visible). */
const clampX = (x: number, w: number): number => Math.max(14, Math.min(CANVAS_W - w - 24, x))
const clampY = (y: number, h: number): number => Math.max(14, Math.min(CANVAS_H - h - 24, y))
const PIN_Y = 52
const CANVAS_W = 900
const CANVAS_H = 460

type Node = { kind: 'module' } | { kind: 'block'; name: string } | { kind: 'param'; name: string }

/** DeltaV Control Studio palette groups (function block names as listed in the palette). */
const PALETTE_GROUPS: Record<string, string[]> = {
  'Advanced Control': ['FLC', 'NN', 'MPC', 'PRED', 'DT'],
  'Analog Control': ['PID', 'BG', 'CTLSL', 'FFET', 'LL', 'MAN', 'RAT', 'SPLTR', 'ISEL'],
  'Calculation/Logic': ['ACT', 'AND', 'BDE', 'BFI', 'BFO', 'CALC', 'CMP', 'CND', 'MLTX', 'NDE', 'NOT', 'OR', 'PDE', 'RS', 'SR'],
  'I/O': ['AI', 'AO', 'DI', 'DO', 'MAI', 'MDI', 'MDO', 'PIN'],
  'Math': ['ABS', 'ADD', 'DIV', 'INT', 'MLTY', 'SCLR', 'SUB'],
  'Timer/Counter': ['CTR', 'DLY', 'RET', 'TP']
}

/** Small palette icons: parameter shapes for Special Items, a mini function block for blocks. */
function PaletteGlyph({ kind, label }: { kind: string; label?: string }): JSX.Element {
  const stroke = '#2c4f7c'
  const shape = kind === 'Input Parameter' ? <><path d="M2 4 H14 L19 9 L14 14 H2 Z" fill="#fff" stroke={stroke} /><path d="M19 9 H22" stroke={stroke} /></>
    : kind === 'Output Parameter' ? <><path d="M7 4 H20 V14 H7 L2 9 Z" fill="#fff" stroke={stroke} /><path d="M0 9 H2" stroke={stroke} /></>
    : kind === 'Internal Read Parameter' ? <><rect x="2" y="4" width="18" height="10" fill="#fff" stroke={stroke} /><text x="11" y="12.5" fontSize="8" textAnchor="middle" fill={stroke}>R</text></>
    : kind === 'Internal Write Parameter' ? <><rect x="2" y="4" width="18" height="10" fill="#fff" stroke={stroke} /><text x="11" y="12.5" fontSize="8" textAnchor="middle" fill={stroke}>W</text></>
    : kind === 'Embedded Composite' ? <><rect x="2" y="2" width="18" height="14" fill="#fff" stroke={stroke} /><rect x="6" y="6" width="10" height="6" fill="#dfe8f3" stroke={stroke} /></>
    : kind === 'Linked Composite' ? <><rect x="2" y="2" width="18" height="14" fill="#fff" stroke={stroke} /><path d="M7 9 h8 M12 6 l3 3 l-3 3" fill="none" stroke={stroke} /></>
    : <><rect x="3" y="2" width="16" height="14" fill="#eef2f7" stroke={stroke} /><rect x="3" y="2" width="16" height="4" fill="#c9d6e6" stroke={stroke} />
        <path d="M0 11 H3 M19 11 H22" stroke={stroke} /><text x="11" y="14" fontSize="5.5" textAnchor="middle" fill={stroke}>{(label ?? '').slice(0, 4)}</text></>
  return <svg className="cs-pal-glyph" width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">{shape}</svg>
}
type Menu = Parameters<typeof ContextMenu>[0]['menu']

function pinPosition(d: ModuleDefinition, end: string, pos: (id: string) => { x: number; y: number }): { x: number; y: number } | null {
  if (end.includes('/')) {
    const [block, pin] = end.split('/')
    const b = d.blocks[block]
    if (!b) return null
    const p = pos(block)
    return BLOCK_PINS[b.type].outputs.includes(pin) ? { x: p.x + BLOCK_W + 10, y: p.y + PIN_Y } : { x: p.x - 10, y: p.y + PIN_Y }
  }
  const def = d.params[end]
  if (!def?.special) return null
  const p = pos(end)
  return def.special.item === 'INPUT' ? { x: p.x + PARAM_W + 8, y: p.y + PARAM_H / 2 } : { x: p.x - 8, y: p.y + PARAM_H / 2 }
}

const route = (a: { x: number; y: number }, b: { x: number; y: number }): string => {
  const mid = Math.round((a.x + b.x) / 2)
  return `M${a.x},${a.y} H${mid} V${b.y} H${b.x}`
}

const CONNECTION: Partial<Record<ParamDef['type'], string>> = {
  extref: 'Input', intref: 'Internal read', fstatus: 'Input', dynamic: 'Output', connector: 'Input'
}

export function ClassStudio(): JSX.Element {
  const className = useUi(s => s.studioClass)!
  const instanceTag = useUi(s => s.studioInstance)
  const close = useUi(s => s.closeClassStudio)
  const openClassStudio = useUi(s => s.openClassStudio)
  const focusExplorer = useUi(s => s.focusExplorer)
  const lib = useLibrary()
  const module = useStore(s => (instanceTag ? s.modules[instanceTag] : undefined))
  const cls = lib.classes[className]
  const inst = instanceTag ? lib.instances[instanceTag] : undefined
  const readOnly = !!instanceTag
  const d: ModuleDefinition | undefined = readOnly ? (instanceTag ? instanceDefinition(instanceTag) : undefined) : lib.draftOf(className)
  const dirty = !readOnly && !!lib.drafts[className]

  const historyActions = useDraftHistory(cls?.definition, lib.drafts[className], value => {
    if (!value) useLibrary.getState().discardDraft(className)
    else useLibrary.setState(s => ({ drafts: { ...s.drafts, [className]: value } }))
  }, !readOnly)
  const studio = useBatchView()
  const { zoom } = studio
  const [clipboard, setClipboard] = useState<{ name: string; def: ParamDef } | null>(null)
  const [palOpen, setPalOpen] = useState('Special Items')
  const alarms = useStore(s => s.alarms)
  const [node, selectNode] = useState<Node>({ kind: 'block', name: 'AI1' })
  const [editing, setEditing] = useState<{ path: string; pending?: ParamDef } | null>(null)
  const [moduleProps, setModuleProps] = useState(false)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [selectedWire, setSelectedWire] = useState<number | null>(null)
  const [wiring, setWiring] = useState<{ from: string; x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [moving, setMoving] = useState<{ id: string; ox: number; oy: number; x: number; y: number } | null>(null)
  const [downloading, setDownloading] = useState(false)
  const svg = useRef<SVGSVGElement>(null)

  useEffect(() => {
    if (!menu) return
    const shut = (): void => setMenu(null)
    window.addEventListener('mousedown', shut)
    return () => window.removeEventListener('mousedown', shut)
  }, [menu])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (readOnly || useUi.getState().display !== 'studio') return
      if (e.key === 'Escape') { setWiring(null); setMoving(null); setSelectedWire(null) }
      if (e.key === 'Delete' && selectedWire !== null && !(e.target as Element).closest?.('input, textarea, select, dialog')) {
        e.preventDefault(); deleteWire(selectedWire)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  if (!cls || !d) return <div className="display studio"><div className="exp-empty">Control Module Class {className} was not found.
    {' '}<button className="tbtn sm" onClick={close}>Close</button></div></div>

  const edit = (fn: (draft: ModuleDefinition) => string | null | void): boolean => alertResult(lib.editDraft(className, fn))
  const save = (): void => { alertResult(useLibrary.getState().saveClass(className)) }
  const closeStudio = (): void => {
    if (!dirty) { close(); return }
    void confirmCloseStudio().then(ok => { if (ok) close() })
  }
  const setNode = (next: Node): void => {
    selectNode(next)
    setSelectedWire(null)
  }
  const deleteWire = (i: number): void => { if (edit(draft => { draft.wires.splice(i, 1) })) setSelectedWire(null) }
  const pos = (id: string): { x: number; y: number } => {
    if (moving?.id === id) return { x: moving.x, y: moving.y }
    const b = d.blocks[id]
    if (b) return { x: clampX(b.x, BLOCK_W), y: clampY(b.y, BLOCK_H) }
    const s = d.params[id]?.special
    return { x: clampX(s?.x ?? 0, PARAM_W), y: clampY(s?.y ?? 0, PARAM_H) }
  }
  const point = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const r = svg.current?.getBoundingClientRect()
    return { x: (e.clientX - (r?.left ?? 0)) / zoom, y: (e.clientY - (r?.top ?? 0)) / zoom }
  }

  const paramsOf = (n: Node): { path: string; name: string; def: ParamDef }[] => {
    if (n.kind === 'block') return Object.entries(d.blocks[n.name]?.params ?? {}).map(([name, def]) => ({ path: `${n.name}/${name}`, name, def }))
    if (n.kind === 'param') return d.params[n.name] ? [{ path: n.name, name: n.name, def: d.params[n.name] }] : []
    return Object.entries(d.params).map(([name, def]) => ({ path: name, name, def }))
  }
  const rows = paramsOf(node).sort((a, b) => a.name.localeCompare(b.name))
  const valueOf = (path: string, def: ParamDef): string => {
    if (readOnly && module?.type === 'AI' && (path === 'AI1/PV' || path === 'AI1/OUT')) return module.pvBad ? 'Bad' : fmt(module.pv, module.decimals)
    return formatParamValue(def)
  }

  const applyParam = (path: string, pending?: ParamDef) => (r: ParamDialogResult): string | null => {
    if (readOnly) {
      const res = useLibrary.getState().setOverride(instanceTag!, path, r.flag ? null : r.value)
      return res.ok ? null : res.error
    }
    const res = lib.editDraft(className, draft => {
      if (pending) {
        if (draft.params[path] || draft.blocks[path]) return `${path} already exists in this module`
        draft.params[path] = { ...pending }
      }
      const def = getParam(draft, path)
      if (!def) return `${path} no longer exists`
      if (def.special) {
        const name = r.name.toUpperCase()
        if (name !== path) {
          if (!isValidDeltaVTag(name)) return 'Parameter names must be 1-16 characters using letters, digits, $, - or _'
          if (draft.params[name] || draft.blocks[name]) return `${name} already exists in this module`
          draft.params[name] = def
          delete draft.params[path]
          draft.wires = draft.wires.map(w => ({ from: w.from === path ? name : w.from, to: w.to === path ? name : w.to }))
        }
        def.type = r.type
      }
      def.value = r.value
      def.allowInstance = def.type === 'extref' || r.flag
    })
    if (!res.ok) return res.error
    if (pending || (d.params[path]?.special && r.name.toUpperCase() !== path)) {
      setNode({ kind: 'param', name: r.name.toUpperCase() })
    }
    return null
  }

  // The palette opens Properties before adding the parameter. Cancel must leave
  // the original configuration and any unrelated draft changes untouched.
  const addInputParameter = (x: number, y: number): void => {
    setEditing({
      path: defaultSpecialName(d, 'INPUT'),
      pending: {
        type: 'extref', category: 'I/O', value: '', allowInstance: true,
        description: 'Input parameter',
        special: { item: 'INPUT', x: Math.round(x), y: Math.round(y) }
      }
    })
  }

  const dropPalette = (e: React.DragEvent): void => {
    if (!e.dataTransfer.getData(DRAG_PALETTE) || readOnly) return
    e.preventDefault()
    const p = point(e)
    addInputParameter(clampX(p.x - PARAM_W / 2, PARAM_W), clampY(p.y - PARAM_H / 2, PARAM_H))
  }

  const startMove = (id: string, e: React.MouseEvent): void => {
    if (readOnly || e.button !== 0) return
    const p = point(e)
    const cur = pos(id)
    setMoving({ id, ox: p.x - cur.x, oy: p.y - cur.y, x: cur.x, y: cur.y })
  }
  const onMouseMove = (e: React.MouseEvent): void => {
    const p = point(e)
    if (moving) {
      const w = d.blocks[moving.id] ? BLOCK_W : PARAM_W
      setMoving({ ...moving, x: Math.round(clampX(p.x - moving.ox, w)), y: Math.round(clampY(p.y - moving.oy, d.blocks[moving.id] ? BLOCK_H : PARAM_H)) })
    }
    if (wiring) setWiring({ ...wiring, x2: p.x, y2: p.y })
  }
  const onMouseUp = (): void => {
    if (moving) {
      const { id, x, y } = moving
      const b = d.blocks[id]
      const s = d.params[id]?.special
      setMoving(null)
      if ((b && (b.x !== x || b.y !== y)) || (s && (s.x !== x || s.y !== y))) edit(draft => {
        if (draft.blocks[id]) { draft.blocks[id].x = x; draft.blocks[id].y = y }
        else if (draft.params[id]?.special) { draft.params[id].special!.x = x; draft.params[id].special!.y = y }
      })
    }
    setWiring(null)
  }
  const startWire = (from: string, e: React.MouseEvent): void => {
    if (readOnly || e.button !== 0) return
    e.stopPropagation()
    setSelectedWire(null)
    const p = pinPosition(d, from, pos)
    if (p) setWiring({ from, x1: p.x, y1: p.y, x2: p.x, y2: p.y })
  }
  const endWire = (to: string, e: React.MouseEvent): void => {
    if (!wiring) return
    e.stopPropagation()
    alertResult(lib.connect(className, wiring.from, to))
    setWiring(null)
  }
  const deleteParam = (name: string): void => {
    if (edit(draft => { delete draft.params[name]; draft.wires = draft.wires.filter(w => w.from !== name && w.to !== name) })) setNode({ kind: 'block', name: 'AI1' })
  }

  const nodeMenu = (n: Node, e: React.MouseEvent): void => {
    e.preventDefault()
    setNode(n)
    const name = n.kind === 'module' ? className : n.name
    setMenu({ x: e.clientX, y: e.clientY, label: name, items: [
      { label: 'Properties...', onClick: () => n.kind === 'param' ? setEditing({ path: n.name }) : n.kind === 'module' ? setModuleProps(true) : studio.show('params') },
      ...(n.kind === 'param' && !readOnly ? [{ label: 'Delete', danger: true, onClick: () => deleteParam(n.name) }] : []),
      ...(n.kind === 'block' ? [{ label: 'Delete', disabled: 'The template AI1 block is required by this class' }] : []),
      { label: "What's this?", onClick: () => window.alert(n.kind === 'block' ? 'AI1 — Analog Input function block. With SIMULATE enabled, the SIMULATE_IN value (or SIMULATE value) replaces the I/O channel value.' :
        n.kind === 'param' ? 'Input Parameter — a module-level parameter. As an External Reference it reads another module\'s parameter (for example TI-101/AI1/PV).' :
          'Control Module Class — the common logic for every module created from it.') }
    ] })
  }

  const title = readOnly ? `${inst?.area ?? ''}/${instanceTag} (class ${className})` : `Advanced Definitions/Control Module Classes/${cls.category}/${className}`
  const editingDef = editing ? editing.pending ?? getParam(d, editing.path) : undefined
  const classDef = editing && readOnly ? getParam(cls.definition, editing.path) : undefined
  const assigned = instanceTag ? lib.assignments[instanceTag] : undefined
  const classOnly = 'A Control Module Class has no runtime; download the control modules created from it'
  const notModeled = 'This command is not implemented in the simulator'
  const licensed = (name: string): string => `${name} is an optional licensed DeltaV application and is not included in this simulator`

  const parameters: BatchRow[] = rows.map(({ path, name, def }) => ({
    name, path, value: valueOf(path, def), description: def.description,
    category: def.category, type: PARAM_TYPE_LABEL[def.type],
    connection: CONNECTION[def.type] ?? 'Internal',
    quick: instanceConfigurable(def), user: !!def.special,
    instance: readOnly && inst && path in inst.overrides ? 'Instance value' :
      instanceConfigurable(def) ? (readOnly ? 'Library default' : 'Configurable') : '',
    open: () => setEditing({ path }),
    menu: e => {
      e.preventDefault()
      setMenu({ x: e.clientX, y: e.clientY, label: name, items: [
        { label: 'Add...', disabled: readOnly ? 'Open the class to edit' : undefined,
          onClick: () => addInputParameter(40, 120) },
        { label: 'Properties...', onClick: () => setEditing({ path }) }
      ] })
    }
  }))
  const selectedParam = node.kind === 'param' && d.params[node.name]?.special ? d.params[node.name] : null
  const copy = (cut: boolean): void => {
    if (node.kind !== 'param' || !selectedParam) return
    setClipboard({ name: node.name, def: structuredClone(selectedParam) })
    if (cut && !readOnly) deleteParam(node.name)
  }
  const paste = (): void => {
    if (!clipboard || readOnly) return
    const { name, def } = clipboard
    let next = name
    for (let i = 1; d.params[next] || d.blocks[next]; i++) next = name.slice(0, 11) + '_' + i
    const param = structuredClone(def)
    if (param.special && next !== name) param.special.y = clampY(param.special.y + 52, PARAM_H)
    if (edit(draft => { draft.params[next] = param })) setNode({ kind: 'param', name: next })
  }
  const note = async (index?: number): Promise<void> => {
    if (readOnly) return
    const text = await askValue('Diagram text (leave empty to remove)', index === undefined ? '' : d.notes?.[index])
    if (text === null) return
    edit(draft => {
      const notes = draft.notes ??= []
      if (index !== undefined) notes.splice(index, 1, ...(text.trim() ? [text.trim()] : []))
      else if (text.trim()) notes.push(text.trim())
    })
  }
  const download = readOnly && assigned ? () => setDownloading(true) : undefined
  return <BatchStudio {...historyActions} view={studio} className="class-studio"
    selection={node.kind === 'module' ? undefined : node.name}
    data={{ 'data-class-studio': className, 'data-instance': instanceTag ?? undefined }}
    title={`[${title}] - Control Studio${readOnly ? ' (Read-Only)' : dirty ? ' *' : ''}`}
    detail={readOnly ? `Class-based module · ${downloadState(lib, instanceTag!)}` :
      `Class revision ${cls.revision}${dirty ? ' · unsaved changes' : ' · saved'}`}
    notice={readOnly && lib.drafts[className] && <div className="sp-note" role="note" data-unsaved-class={className} style={{ margin: '2px 6px', maxWidth: 'none' }}>
        Class {className} has unsaved changes in Control Studio; this module shows the saved class. Open {className}, then File → Save (Ctrl+S) to apply them.
        <button className="tbtn sm" style={{ marginLeft: 8 }} onClick={() => openClassStudio(className)}>Open {className}</button>
      </div>}
    onSave={dirty ? save : undefined} onDownload={download}
    onDiscard={() => { lib.discardDraft(className); setNode({ kind: 'block', name: 'AI1' }) }}
    onProperties={() => setModuleProps(true)} onClose={closeStudio}
    home={<>
      <Group label="Clipboard">
        <Btn glyph="paste" label="Paste" onClick={paste} off={readOnly || !clipboard ? "Copy an input parameter first" : undefined} />
        <Stack>
          <Btn glyph="cut" label="Cut" small onClick={() => copy(true)} off={readOnly || !selectedParam ? "Select an input parameter" : undefined} />
          <Btn glyph="copy" label="Copy" small onClick={() => copy(false)} off={readOnly || !selectedParam ? "Select an input parameter" : undefined} />
        </Stack>
      </Group>
      <Group label="Module">
        <Btn glyph="download" label="Download" onClick={readOnly && assigned ? () => setDownloading(true) : undefined}
          off={readOnly ? (assigned ? undefined : 'Assign the module to a controller first (drag its area onto a controller in Explorer)') : classOnly} />
        <Btn glyph="assign" label="Assign To Node" onClick={readOnly ? () => focusExplorer(instanceTag!) : undefined}
          off={readOnly ? undefined : classOnly} />
        <Stack>
          <Btn glyph="collection" label="History Collection" small off={notModeled} />
          <Btn glyph="recorder" label="History Recorder" small off={readOnly ? notModeled : classOnly} />
          <Btn glyph="properties" label="Properties" small onClick={() => setModuleProps(true)} />
        </Stack>
      </Group>
      <Group label="Insert">
        <Btn glyph="moduleParameter" label="Module Parameter" onClick={readOnly ? undefined : () => addInputParameter(40, 120)}
          off={readOnly ? 'Class-based modules are edited through their class' : undefined} />
        <Stack>
          <Btn glyph="custom" label="Custom" small off="Custom diagram objects are not implemented" />
          <Btn glyph="textBox" label="Text Box" small onClick={() => void note()} off={readOnly ? "Open the class to edit" : undefined} />
          <Btn glyph="stateItem" label="State Item" small off="State items are not implemented" />
        </Stack>
      </Group>
      <Group label="Alarms">
        <Btn glyph="alarm" label="Alarm" onClick={() => studio.show('alarms')} />
        <Btn glyph="alarmGroups" label="Alarm Groups Configuration" off="Alarm groups are not modeled" />
        <Btn glyph="alarmGroupRefs" label="Alarm Groups Assignment References" off="Alarm group assignments and references are not modeled" />
      </Group>
      <Group label="Algorithm">
        <Btn glyph="editObject" label="Edit Object" onClick={() => node.kind === 'param' ? setEditing({ path: node.name }) : node.kind === 'module' ? setModuleProps(true) : studio.show('params')} />
        <Btn glyph="drillDown" label="Drill Down" off="AI1 has no nested block level" />
        <Btn glyph="backOut" label="Back Out" off="Already at the module level" />
      </Group>
      <Group label="Diagram Mode">
        <Btn glyph="onlineDebug" label="On-Line Debug" active={readOnly} off={readOnly ? undefined : classOnly} />
        <Btn glyph="edit" label="Edit" active={!readOnly} off={readOnly ? 'Open the class to edit its logic' : undefined} />
      </Group>
      <Group label="Class">
        <Stack>
          <Btn glyph="configure" label="Configure" small onClick={readOnly ? () => openClassStudio(className) : undefined}
            off={readOnly ? undefined : 'You are editing the class'} />
          <Btn glyph="namedSet" label="Named Set" small off="Named sets are configured in DeltaV Explorer Setup" />
        </Stack>
      </Group>
      <Group label="Advanced">
        <Stack>
          <Btn glyph="tune" label="Tune with Insight" small off={licensed('Tune with InSight')} />
          <Btn glyph="predict" label="Predict" small off={licensed('Predict and PredictPro')} />
          <Btn glyph="neural" label="Neural" small off={licensed('Neural')} />
        </Stack>
      </Group>
      <Group label="Version Control">
        <Btn glyph="checkOut" label="Check Out" off="Configuration Audit Trail (Version Control) is an optional licensed feature; class saves are recorded in the Event Journal" />
      </Group>
    </>}
    tree={<div role="tree" aria-label="Module hierarchy">
      <div className={'cs7-node' + (node.kind === 'module' ? ' on' : '')} role="treeitem" onClick={() => setNode({ kind: 'module' })}
        onContextMenu={e => nodeMenu({ kind: 'module' }, e)} onDoubleClick={() => setModuleProps(true)}>
        <ModuleIcon kind="control" /> {readOnly ? instanceTag : className}
      </div>
    </div>}
    contents={<div role="tree" aria-label={`Contents of ${instanceTag ?? className}`}>
      {Object.values(d.blocks).map(b => <button key={b.name} type="button" role="treeitem"
        className={'cs7-node' + (node.kind === 'block' && node.name === b.name ? ' on' : '')}
        onClick={() => setNode({ kind: 'block', name: b.name })} onContextMenu={e => nodeMenu({ kind: 'block', name: b.name }, e)}>
        <BlockIcon size={14} analog />{b.name}
      </button>)}
      {Object.entries(d.params).filter(([, def]) => def.special).map(([name]) => <button key={name} type="button" role="treeitem"
        className={'cs7-node' + (node.kind === 'param' && node.name === name ? ' on' : '')}
        onClick={() => setNode({ kind: 'param', name })} onContextMenu={e => nodeMenu({ kind: 'param', name }, e)} onDoubleClick={() => setEditing({ path: name })}>
        <span className="cs-param-ico">▭</span>{name}
      </button>)}
    </div>}
    parameters={<BatchParameters label="Parameters" online={readOnly} rows={parameters} />}
    diagram={
      <div className="cs7-diagram"
        onDragOver={e => { if (!readOnly && e.dataTransfer.types.includes(DRAG_PALETTE)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
        aria-label={className + ' diagram'} onDrop={dropPalette}>
        <svg ref={svg} className="cs-diagram fbd-canvas-svg" width={CANVAS_W * zoom} height={CANVAS_H * zoom} viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
          role="img" aria-label={`${className} function block diagram`}
          onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp} onMouseDown={() => setNode({ kind: 'module' })}>
          <text x={CANVAS_W / 2} y={20} textAnchor="middle">{d.description}</text>
          {d.notes?.map((text, i) => <text key={i} x={16} y={44 + 18 * i}
            style={{ cursor: readOnly ? 'default' : 'text' }} onDoubleClick={() => void note(i)}>{text}</text>)}
          {d.wires.map((w: Wire, i) => {
            const a = pinPosition(d, w.from, pos)
            const b = pinPosition(d, w.to, pos)
            if (!a || !b) return null
            return <g key={`${w.from}-${w.to}`} data-wire={`${w.from}->${w.to}`}>
              <path d={route(a, b)} className={'cs-wire' + (selectedWire === i ? ' sel' : '')} />
              <path d={route(a, b)} className="cs-wire-hit" onMouseDown={e => { e.stopPropagation(); setSelectedWire(i) }}
                onContextMenu={e => { e.preventDefault(); if (!readOnly) setMenu({ x: e.clientX, y: e.clientY, label: `${w.from} → ${w.to}`, items: [
                  { label: 'Delete connection', danger: true, onClick: () => deleteWire(i) }] }) }} />
            </g>
          })}
          {wiring && <path d={route({ x: wiring.x1, y: wiring.y1 }, { x: wiring.x2, y: wiring.y2 })} className="cs-wire drawing" />}
          {Object.values(d.blocks).map(b => {
            const p = pos(b.name)
            const pins = BLOCK_PINS[b.type]
            const sel = node.kind === 'block' && node.name === b.name
            return <g key={b.name} onDoubleClick={() => studio.show('params')} transform={`translate(${p.x},${p.y})`} data-block={b.name}
              onMouseDown={e => { e.stopPropagation(); setNode({ kind: 'block', name: b.name }); startMove(b.name, e) }}
              onContextMenu={e => nodeMenu({ kind: 'block', name: b.name }, e)}>
              <text x={BLOCK_W / 2} y={-6} className="cs-block-badge" textAnchor="middle">{b.type}</text>
              <rect width={BLOCK_W} height={BLOCK_H} className={'cs-block' + (sel ? ' sel' : '')} />
              <rect width={BLOCK_W} height={22} className="cs-block-head" />
              <text x={BLOCK_W / 2} y={15} textAnchor="middle" className="cs-block-name">{b.name}</text>
              <g transform={`translate(${BLOCK_W - 19},3)`}><BlockIcon analog /></g>
              {sel && [0, BLOCK_W].flatMap(x => [0, BLOCK_H].map(y =>
                <rect key={x + '-' + y} x={x - 3} y={y - 3} width={6} height={6} />))}
              <text x={BLOCK_W - 5} y={BLOCK_H - 6} textAnchor="end">#1</text>
              {pins.inputs.map(pin => <g key={pin} data-pin={`${b.name}/${pin}`} onMouseUp={e => endWire(`${b.name}/${pin}`, e)}>
                <line x1={-10} y1={PIN_Y} x2={0} y2={PIN_Y} className="cs-pin-line" />
                <rect x={-14} y={PIN_Y - 4} width={8} height={8} className={'cs-pin in' + (wiring ? ' armed' : '')} />
                <text x={4} y={PIN_Y + 3} className="cs-pin-label">{pin}</text>
              </g>)}
              {pins.outputs.map(pin => <g key={pin} data-pin={`${b.name}/${pin}`} onMouseDown={e => startWire(`${b.name}/${pin}`, e)}>
                <line x1={BLOCK_W} y1={PIN_Y} x2={BLOCK_W + 10} y2={PIN_Y} className="cs-pin-line" />
                <rect x={BLOCK_W + 6} y={PIN_Y - 4} width={8} height={8} className="cs-pin out" />
                <text x={BLOCK_W - 4} y={PIN_Y + 3} textAnchor="end" className="cs-pin-label">{pin}</text>
              </g>)}
              <line x1={0} y1={BLOCK_H - 18} x2={BLOCK_W} y2={BLOCK_H - 18} className="cs-block-rule" />
              <text x={6} y={BLOCK_H - 6} className="cs-pin-label dim">{readOnly && module?.type === 'AI' ? `PV ${module.pvBad ? 'Bad' : fmt(module.pv, module.decimals)} ${module.unit}` : (d.blocks[b.name].params.SIMULATE.value as { enabled: boolean }).enabled ? 'SIMULATE enabled' : ''}</text>
            </g>
          })}
          {Object.entries(d.params).filter(([, def]) => def.special).map(([name, def]) => {
            const p = pos(name)
            const input = def.special!.item === 'INPUT'
            const sel = node.kind === 'param' && node.name === name
            const path = typeof def.value === 'string' ? def.value : ''
            return <g key={name} transform={`translate(${p.x},${p.y})`} data-special={name}
              onMouseDown={e => { e.stopPropagation(); setNode({ kind: 'param', name }); startMove(name, e) }}
              onDoubleClick={() => setEditing({ path: name })} onContextMenu={e => nodeMenu({ kind: 'param', name }, e)}>
              <path d={input ? `M0 0 H${PARAM_W - 10} l10 12 -10 12 H0 Z` : `M10 0 H${PARAM_W} V24 H10 L0 12 Z`} className={'cs-special' + (sel ? ' sel' : '')} />
              <text x={input ? (PARAM_W - 14) / 2 : PARAM_W / 2 + 7} y={16} textAnchor="middle" className="cs-block-name">{name}</text>
              <text x={PARAM_W / 2} y={PARAM_H + 13} textAnchor="middle" className="cs-pin-label">{path || (def.type === 'extref' ? '' : PARAM_TYPE_LABEL[def.type])}</text>
              {input ? <g data-pin={name} onMouseDown={e => startWire(name, e)}>
                <line x1={PARAM_W} y1={PARAM_H / 2} x2={PARAM_W + 8} y2={PARAM_H / 2} className="cs-pin-line" />
                <rect x={PARAM_W + 4} y={8} width={8} height={8} className="cs-pin out" />
              </g> : <g data-pin={name} onMouseUp={e => endWire(name, e)}>
                <circle cx={-8} cy={PARAM_H / 2} r={5} className="cs-pin in" />
              </g>}
            </g>
          })}
        </svg>
      </div>
    }
    palette={<>
      {['Special Items', ...Object.keys(PALETTE_GROUPS)].map(group => <div key={group}>
        <PaletteHead label={group} open={palOpen === group}
          onClick={() => setPalOpen(palOpen === group ? '' : group)} />
        {palOpen === group && <div className="cs7-pal-grid">
          {group === 'Special Items' ? <>
            <button type="button" className="cs7-pal-item" disabled={readOnly}
              draggable={!readOnly} data-palette="Input Parameter"
              title={readOnly ? 'Edit the class to add a parameter' : 'Click or drag onto the diagram'}
              onClick={() => addInputParameter(40, 120)}
              onDragStart={e => {
                e.dataTransfer.setData(DRAG_PALETTE, 'INPUT')
                e.dataTransfer.setData('text/plain', 'Input Parameter')
                e.dataTransfer.effectAllowed = 'copy'
              }}>
              <PaletteGlyph kind="Input Parameter" />Input Parameter
            </button>
            {['Output Parameter', 'Internal Read Parameter', 'Internal Write Parameter',
              'Embedded Composite', 'Linked Composite'].map(x =>
              <button type="button" key={x} className="cs7-pal-item" disabled
                title="Unavailable for this class"><PaletteGlyph kind={x} />{x}</button>)}
          </> : PALETTE_GROUPS[group].map(b =>
            <button type="button" key={b} className="cs7-pal-item" disabled data-palette={b}
              title={b + ' is unavailable for the ANALOG class template'}>
              <BlockIcon size={30} analog={group === 'Analog Control' || b === 'AI'} />{b}
            </button>)}
        </div>}
      </div>)}
    </>}
    lower={
      <table aria-label="Alarm View">
        <thead><tr><th>Alarm</th><th>Word</th><th>State</th><th>Parameter</th><th>Limit Value</th><th>Enabled</th><th>Invert</th><th>Priority</th><th>Functional Class</th><th>Alarm Description</th></tr></thead>
        <tbody>
          {Object.entries(d.alarms).map(([name, a]) => <tr key={name} data-alarm={name}
            onContextMenu={e => { e.preventDefault(); if (!readOnly) setMenu({ x: e.clientX, y: e.clientY, label: name, items: [
              { label: a.enabled ? 'Disable' : 'Enable', onClick: () => edit(draft => { draft.alarms[name].enabled = !a.enabled }) }] }) }}>
            <td>{name}</td><td>{a.type}</td><td>{module?.type === 'AI' && !!useLibrary.getState().deployed[module.tag]
              ? alarms.some(x => x.moduleTag === instanceTag && x.type === a.type && x.active)
                ? 'Active' : 'Normal'
              : ''}</td><td>{explorerName(a.parameter)}</td>
            <td onDoubleClick={() => setEditing({ path: a.parameter })} title="Double-click for limit properties">
              {String(getParam(d, a.parameter)?.value ?? '')}</td>
            <td><label className="cs-enable"><input type="checkbox" aria-label={`${name} enabled`} checked={a.enabled} disabled={readOnly}
              onChange={e => edit(draft => { draft.alarms[name].enabled = e.target.checked })} />{a.enabled ? 'True' : 'False'}</label></td>
            <td>False</td>
            <td><select className="exp-alm-select" aria-label={`${name} priority`} value={a.priority} disabled={readOnly}
              onChange={e => edit(draft => { draft.alarms[name].priority = e.target.value as AlarmPriority })}>
              {(['CRITICAL', 'WARNING', 'ADVISORY'] as AlarmPriority[]).map(p => <option key={p} value={p}>{p}</option>)}
            </select></td>
            <td>Not classified</td><td>{a.type} alarm on {explorerName(a.parameter)}</td>
          </tr>)}
        </tbody>
      </table>
    }
    status={readOnly ? `Assigned to: ${assigned ?? 'Not assigned'}${module?.type === 'AI' && module.statusText ? ' · ' + module.statusText : ''}` :
      `${Object.values(lib.instances).filter(i => i.className === className).length} module(s) use this class`}>
    {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    {editing && editingDef && <LibraryParamDialog key={editing.path} title={explorerName(editing.path)} name={editing.path.split('/').pop()!}
      def={editingDef} mode={readOnly ? 'instance' : 'class'}
      value={editingDef.value} classValue={classDef?.value}
      flag={readOnly ? !(inst && editing.path in inst.overrides) : editingDef.allowInstance}
      readOnly={readOnly && !instanceConfigurable(editingDef)}
      onOk={applyParam(editing.path, editing.pending)} onClose={() => setEditing(null)} />}
    {moduleProps && <ModulePropertiesDialog definition={d} name={readOnly ? instanceTag! : className} readOnly={readOnly}
      onOk={next => { edit(draft => { Object.assign(draft, next) }); setModuleProps(false) }} onClose={() => setModuleProps(false)} />}
    {downloading && instanceTag && assigned && <ControllerDownloadDialog controller={assigned} tag={instanceTag} onClose={() => setDownloading(false)} />}
  </BatchStudio>
}

const DISPLAY_CHOICES = ['Process', 'OVW_REF', 'ALARMLIST']

export function ModulePropertiesDialog({ definition, name, readOnly, onOk, onClose }: {
  definition: ModuleDefinition; name: string; readOnly: boolean
  onOk: (next: Pick<ModuleDefinition, 'description' | 'primaryDisplay' | 'detailDisplay' | 'instrumentDisplay'>) => void; onClose: () => void
}): JSX.Element {
  const [v, setV] = useState({ description: definition.description, primaryDisplay: definition.primaryDisplay,
    detailDisplay: definition.detailDisplay, instrumentDisplay: definition.instrumentDisplay })
  const field = (key: keyof typeof v, label: string, list = false): JSX.Element => <label>{label}
    <input aria-label={label} value={v[key]} disabled={readOnly} list={list ? 'cs-display-choices' : undefined}
      onChange={e => setV({ ...v, [key]: e.target.value })} />
  </label>
  return <SimulatorDialog className="module-download-dialog lib-param-dialog" label={`${name} Properties`} onClose={onClose}>
    <datalist id="cs-display-choices">{DISPLAY_CHOICES.map(x => <option key={x} value={x} />)}</datalist>
    <div className="lib-dlg-fields">
      <div className="exp-props-subhead">General</div>
      {field('description', 'Description')}
      <div className="exp-props-subhead">Displays</div>
      {field('primaryDisplay', 'Primary control display', true)}
      {field('detailDisplay', 'Detail display', true)}
      {field('instrumentDisplay', 'Instrument area display', true)}
    </div>
    <div className="traditional-channel-form">
      <button className="tbtn sm" disabled={readOnly} onClick={() => onOk({ ...v, description: v.description.trim(), primaryDisplay: v.primaryDisplay.trim(),
        detailDisplay: v.detailDisplay.trim(), instrumentDisplay: v.instrumentDisplay.trim() })}>OK</button>
      <button className="tbtn sm" onClick={onClose}>Cancel</button>
    </div>
  </SimulatorDialog>
}
