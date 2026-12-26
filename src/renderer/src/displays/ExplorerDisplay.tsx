import { VirtualIoPanel } from '../components/VirtualIoPanel'
import { useEm } from '../engine/emStore'
import { useExecutive } from '../engine/executive'
import { ControllerIo } from '../components/ControllerIo'
import { type LibrarySelection } from '../components/LibraryExplorer'
import { FieldbusDetail, DeviceDefinitionRows } from '../components/FieldbusUi'
import { SerialDetail } from '../components/SerialExplorerUi'
import { askValue } from '../components/AppNotices'
import { ClassReferences, EngineeringClasses, CLASS_DRAG, type EngineeringSelection } from '../components/EngineeringClasses'
import { BatchDetail, ProcessCellRows, DRAG_PCELL_CLASS, DRAG_MODULE, batchLabel, useBatchEnabled } from '../components/BatchExplorer'
import { ExecutiveRows, RecipesTree } from '../components/ExecutiveUi'
import { useBatchUi } from '../ui/batchUi'
import { useBatch } from '../engine/batchStore'
import { useLibrary } from '../engine/libraryStore'
import { useVcUi, vcMenuItems } from '../components/VersionControlUi'
import { useCampUi } from '../components/CampaignUi'
import { useHistUi } from '../components/HistorianUi'
import { alertResult, ControllerDownloadDialog, InstanceContents, ContextMenu, useMenu } from '../components/LibraryExplorer'
import { useEffect, useState } from 'react'
import { useStore } from '../engine/store'
import { useUi } from '../ui/uiStore'
import { moduleAlarm, fmt, priorityRank } from '../utils/format'
import { alarmFieldPath } from '../engine/alarmFields'
import { BUILTIN_TAGS, type NewModuleSpec } from '../engine/plant'
import type { AnyModule, AlarmPriority, ModuleType, FbBlockType } from '../engine/types'
import { ContentsList, DvIcon, DvMenuBar, DvToolButton, TreeRow, type DvIconKind } from '../components/ExplorerControls'
import { useWindows } from '../ui/windowStore'
import { PALETTE, type PaletteItem } from '../engine/controlPalette'
import { ModuleIcon, FunctionBlockIcon } from '../components/EngineeringIcons'
import { PaneResizer, usePersistentSize } from '../components/PaneResizer'
import { ModuleDisplayControls } from '../components/ModuleDisplayControls'
import { ModuleScanControls } from '../components/ModuleScanControls'
import { RemoteHostPanel } from '../components/RemoteHostPanel'
import { nextAreaName } from '../engine/areas'
import { moduleNameError } from '../engine/naming'
import { NamedSetControls } from '../components/NamedSetControls'
import { CustomAlarmTypeControls } from '../components/CustomAlarmTypeControls'
import { ConditionDelayAlarmControls } from '../components/ConditionDelayAlarmControls'
import { SfcLifecycleControls } from '../components/SfcLifecycleControls'
import { strategyMembers } from '../utils/strategyMembers'
import { LicensingProperties } from '../components/LicensingProperties'
import { HierarchyPanel } from '../components/HierarchyPanel'
import { AlarmPrioritiesPanel } from '../components/AlarmPrioritiesPanel'
import type { EquipmentModule } from '../engine/equipment'
import { SecurityPropertiesPanel } from '../components/SecurityPropertiesPanel'
import { SignatureSetupPanel } from '../components/SignatureSetupPanel'
import { ExportImportPanel } from '../components/ExportImportPanel'
import { useDatabaseClient } from '../components/useDatabaseClient'
import { useSystem } from '../engine/systemPreferences'
import { DownloadStatusIndicator } from '../components/DownloadStatusIndicator'
import { SimulatorDialog } from '../components/SimulatorDialog'

// DeltaV Explorer-style system hierarchy:
// Process Cell > Area > Unit (Equipment Module) > Control Module.

type SetupView = 'virtualIo' | 'modules' | 'namedSets' | 'alarmTypes' | 'conditionAlarms' | 'licensing' | 'securityParameter' | 'securityField' | 'securityFunction' | 'signatures' | 'export' | 'hierarchy' | 'alarmPriorities'
type MenuKind = 'strategies' | 'area' | 'module' | 'sfc' | 'em' | 'namedSets' | 'namedSet'
const TEMPLATE_DRAG = 'application/x-batchlive-template'
interface Entry {
  key: string
  name: string
  type: string
  status?: { text: string; color?: string }
  icon: JSX.Element
  area?: string
  parentEm?: string
  template?: PaletteItem
  view?: SetupView
  item?: string
  menu?: MenuKind
  children?: Entry[]
  execute?: () => void
}

export function ExplorerDisplay(): JSX.Element {
  useDatabaseClient('DeltaV Explorer')
  const signaturesEnabled = useSystem((s) => s.features.signaturePolicies)
  const modules = useStore((s) => s.modules)
  const sfcs = useStore(s => s.sfcs)
  const sfcLifecycles = useStore(s => s.sfcLifecycle)
  const alarms = useStore((s) => s.alarms)
  const equipment = useStore((s) => s.equipment)
  const processCells = useStore((s) => s.processCells)
  const units = useStore((s) => s.units)
  const areas = useStore((s) => s.areas)
  const namedSets = useStore(s => s.namedSets.configured)
  const customAlarmTypes = useStore(s => s.customAlarmTypes.configured)
  const conditionDelayAlarms = useStore(s => s.conditionDelayAlarms)
  const addArea = useStore((s) => s.createArea)
  const renameArea = useStore((s) => s.renameArea)
  const deleteModule = useStore((s) => s.deleteModule)
  const deleteEquipmentModule = useStore((s) => s.deleteEquipmentModule)
  const selectedTag = useUi((s) => s.selectedTag)
  const select = useUi((s) => s.select)
  const openStudio = useUi((s) => s.openStudio)
  const openSfc = useUi(s => s.openSfc)
  const openFaceplate = useUi((s) => s.openFaceplate)
  const [open, setOpen] = useState<Record<string, boolean>>({
    root: true, library: true, system: true, strategies: true, 'area:FEED': true
  })
  const [treeWidth, setTreeWidth] = usePersistentSize('explorer.treeWidth', 560)
  const [createArea, setCreateArea] = useState<string | null>(null)
  const [createEmArea, setCreateEmArea] = useState<string | null>(null)
  const [newModuleEm, setNewModuleEm] = useState<string | undefined>(undefined)
  const [editingArea, setEditingArea] = useState<{ original: string; value: string } | null>(null)
  const [setupView, setSetupView] = useState<SetupView>('modules')
  const [selectedNamedSet, setSelectedNamedSet] = useState<string | null>(null)
  const [namedSetCreateRequest, setNamedSetCreateRequest] = useState(0)
  const [namedSetPropertiesRequest, setNamedSetPropertiesRequest] =
    useState<{ name: string; serial: number } | null>(null)
  const [selectedAlarmType, setSelectedAlarmType] = useState<string | null>(null)
  const [alarmTypeCreateRequest, setAlarmTypeCreateRequest] = useState(0)
  const [selectedConditionAlarm, setSelectedConditionAlarm] = useState<string | null>(null)
  const [conditionAlarmCreateRequest, setConditionAlarmCreateRequest] = useState(0)
  const [menu, setMenu] = useState<
    { x: number; y: number; kind: MenuKind; target: string } | null
  >(null)

  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])

  const toggle = (k: string): void => setOpen((o) => ({ ...o, [k]: !o[k] }))
  const list = strategyMembers(modules, sfcs, sfcLifecycles)
  const newArea = (): void => {
    const name = nextAreaName(areas)
    if (addArea(name)) {
      setOpen(o => ({ ...o, root: true, system: true, strategies: true, ['area:' + name]: true }))
      setCurrent('area:' + name)
      setSetupView('modules')
      setPicked(null)
      setEditingArea({ original: name, value: name })
    }
    setMenu(null)
  }

  const finishAreaRename = (): void => {
    if (!editingArea) return
    if (renameArea(editingArea.original, editingArea.value)) {
      const name = editingArea.value.trim().toUpperCase()
      setOpen(o => ({ ...o, ['area:' + name]: o['area:' + editingArea.original] ?? true }))
      setCurrent('area:' + name)
      setEditingArea(null)
    }
  }

  const [io, setIo] = useState<LibrarySelection | null>(null)
  const browseIo = (item: LibrarySelection): void => {
    setPicked(null)
    setEngineering(null)
    setIo(item)
  }
  const [engineering, setEngineering] = useState<EngineeringSelection | null>(null)
  const [controllerDownload, setControllerDownload] = useState<string | null>(null)
  const [objectMenu, setObjectMenu] = useMenu()
  const { batch, aum } = useBatchEnabled()
  const cells = useBatch(s => s.processCells)
  const contained = useBatch(s => s.contained)
  const cellMembers = useBatch(s => s.cellMembers)
  const instances = useLibrary(s => s.instances)
  const assignments = useLibrary(s => s.assignments)
  const batchSel = engineering?.t === 'cmClass' || engineering?.t === 'cmCategory' ? null : engineering
  const treeSelection = batchSel ? { kind: 'batch', sel: batchSel } : null
  const [current, setCurrent] = useState('root')
  const [picked, setPicked] = useState<string | null>(null)
  const [template, setTemplate] = useState<PaletteItem>()
  const [find, setFind] = useState<string | null>(null)
  const [help, setHelp] = useState(false)
  const navigate = useUi(s => s.navigate)
  const controllers = useStore(s => s.hardware.controllers)
  const recipes = useStore(s => s.recipes)
  const browseEngineering = (item: EngineeringSelection): void => {
    setPicked(null)
    setIo(null)
    setEngineering(item)
  }
  const activate = (item: Entry): void => {
    setEngineering(null)
    setIo(null)
    setCurrent(item.key)
    setPicked(null)
    setSetupView(item.view ?? 'modules')
    if (item.view === 'namedSets') setSelectedNamedSet(item.item ?? null)
    if (item.view === 'alarmTypes') setSelectedAlarmType(item.item ?? null)
    if (item.view === 'conditionAlarms') setSelectedConditionAlarm(item.item ?? null)
    if (item.menu === 'module' || item.menu === 'sfc') select(item.name)
  }
  const folder = (key: string, name: string, icon: DvIconKind, children: Entry[], type = name): Entry =>
    ({ key, name, type, icon: <DvIcon kind={icon} />, children })
  const setup = (view: SetupView, name: string, items?: string[]): Entry => ({
    key: view, name, type: 'Setup', view, icon: <DvIcon kind={items ? 'folder' : 'item'} />,
    menu: view === 'namedSets' ? 'namedSets' : undefined,
    children: items?.map(item => ({
      key: view + ':' + item, name: item, type: name, icon: <DvIcon kind="item" />, view, item,
      menu: view === 'namedSets' ? 'namedSet' : undefined,
      execute: view === 'namedSets' ? () => {
        setNamedSetPropertiesRequest(prev => ({ name: item, serial: (prev?.serial ?? 0) + 1 }))
      } : undefined
    }))
  })
  const setupFolder = folder('setup', 'Setup', 'setup', [
    setup('namedSets', 'Named Sets', Object.keys(namedSets)),
    setup('alarmTypes', 'Alarm Types', Object.keys(customAlarmTypes)),
    setup('conditionAlarms', 'Condition Alarms', Object.keys(conditionDelayAlarms)),
    folder('security', 'Security', 'folder', [
      setup('securityParameter', 'Parameter Security'), setup('securityField', 'Field Security'),
      setup('securityFunction', 'Function Security'),
      ...(signaturesEnabled ? [setup('signatures', 'Electronic Signatures')] : [])
    ]),
    setup('alarmPriorities', 'Alarm Priorities'), setup('hierarchy', 'Equipment Hierarchy'),
    setup('export', 'Export / Import')
  ])
  const strategies = folder('strategies', 'Control Strategies', 'strategies', areas.map(area => {
    const members: Entry[] = list.filter(m => m.area === area).map(m => ({
      ...m, icon: <ModuleIcon kind="control" size={16} />,
      execute: () => m.menu === 'module' ? openStudio(m.name) : openSfc(m.name)
    }))
    const ems = Object.values(equipment).filter(em => em.area === area)
    const equipmentNode = (em: EquipmentModule): Entry => ({
      key: 'em:' + em.tag, name: em.tag, type: 'Equipment Module · ' + em.description, area,
      icon: <ModuleIcon kind="equipment" size={16} />, menu: 'em',
      execute: () => openStudio(em.tag, 'equipment'),
      children: members.filter(m => m.parentEm === em.tag)
    })
    const cells = Object.values(processCells).filter(cell => cell.area === area)
    const assigned = new Set<string>()
    const children: Entry[] = cells.map(cell => ({
      key: 'cell:' + cell.name, name: cell.name, type: 'Process Cell', area,
      icon: <ModuleIcon kind="cell" size={16} />,
      children: Object.values(units).filter(unit => unit.cell === cell.name).map(unit => {
        assigned.add(unit.name)
        return { key: 'unit:' + unit.name, name: unit.name, type: 'Unit', area,
          icon: <ModuleIcon kind="equipment" size={16} />,
          children: ems.filter(em => em.unit === unit.name).map(equipmentNode) }
      })
    }))
    children.push(...ems.filter(em => !em.unit || !assigned.has(em.unit)).map(equipmentNode))
    children.push(...members.filter(m => !m.parentEm || equipment[m.parentEm]?.area !== area))
    return { ...folder('area:' + area, area, 'area', children, 'Plant Area'), area, menu: 'area' }
  }))
  strategies.menu = 'strategies'
  const library = folder('library', 'Library', 'library', [
    folder('templates', 'FunctionBlockTemplates', 'strategies', PALETTE.map(group =>
      folder('group:' + group.group, group.group, 'folder', group.items.map(item => ({
        key: 'template:' + item.label, name: item.label, type: item.name, template: item,
        icon: <FunctionBlockIcon type={item.label} size={16} />,
        execute: () => { setTemplate(item); setNewModuleEm(undefined); setCreateArea(areas[0]) }
      })), 'Function Block Category'))),
    folder('modules', 'ModuleTemplates', 'strategies',
      (['PID', 'AI', 'AO', 'MOTOR', 'VALVE', 'DI', 'DO'] as const).map(type => ({
        key: 'type:' + type, name: type, type: 'Control Module', icon: <ModuleIcon kind="control" size={16} />,
        template: { label: type, name: type, create: { type } },
        execute: () => {
          setTemplate({ label: type, name: type, create: { type } })
          setNewModuleEm(undefined)
          setCreateArea(areas[0])
        }
      })))
  ], 'Database')
  library.children?.push(folder('advanced', 'Advanced Definitions', 'folder', []))
  const network = folder('network', 'Physical Network', 'network', [
    setup('virtualIo', 'Virtual I/O'),
    folder('proplus', 'ProfessionalPLUS (simulated)', 'workstation', [setup('licensing', 'Licensing Properties')]),
    folder('control', 'Control Network', 'ctlnet', Object.keys(controllers).map(name => ({
      key: 'ctl:' + name, name, type: 'Controller', icon: <DvIcon kind="controller" />,
      execute: () => useUi.getState().locateController(name)
    })))
  ])
  const system = folder('system', 'System Configuration', 'sysconfig', [
    folder('recipes', 'Local Reactor Recipes', 'recipes', Object.values(recipes).map(recipe => ({
      key: 'recipe:' + recipe.name, name: recipe.name, type: recipe.description,
      icon: <DvIcon kind="item" />, execute: () => useUi.getState().openRecipe(recipe.name)
    }))), setupFolder, strategies, network
  ])
  const root = folder('root', 'BatchLive', 'database', [library, system])
  const entries = new Map<string, Entry>()
  const parents = new Map<string, string>()
  const index = (entry: Entry): void => {
    entries.set(entry.key, entry)
    for (const child of entry.children ?? []) {
      parents.set(child.key, entry.key)
      index(child)
    }
  }
  index(root)
  const active = entries.get(current) ?? root
  const target = (picked && entries.get(picked)) || active
  const selected = active.menu === 'module' ? modules[active.name] : undefined
  const selectedSfc = active.menu === 'sfc' ? sfcs[active.name] : undefined
  const selectedArea = target.area ?? areas[0]
  const reveal = (item: Entry): void => {
    const expanded: Record<string, boolean> = {}
    for (let key = parents.get(item.key); key; key = parents.get(key)) expanded[key] = true
    setOpen(prev => ({ ...prev, ...expanded }))
    activate(item)
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.dvx-tree .tv-row.sel')
      ?.scrollIntoView({ block: 'nearest' }))
  }
  const explorerTarget = useUi(s => s.explorerTarget)
  useEffect(() => {
    if (!explorerTarget) return
    const item = entries.get(explorerTarget)
    if (item) reveal(item)
    useUi.setState({ explorerTarget: null })
  }, [explorerTarget])
  const openEntry = (item: Entry): void => {
    reveal(item)
    if (item.children) setOpen(prev => ({ ...prev, [item.key]: true }))
    item.execute?.()
  }
  const launchStudio = (): void => {
    const ui = useUi.getState()
    if (engineering?.t === 'cmClass') return ui.openClassStudio(engineering.name)
    if (engineering?.t === 'emInstance') {
      const instance = useEm.getState().instances[engineering.tag]
      if (instance) return ui.openEmStudio(instance.className, instance.tag)
    }
    if (engineering?.t === 'emClass') return ui.openEmStudio(engineering.name)
    if (engineering?.t === 'class' && engineering.cls === 'phase') return ui.openPhaseStudio(engineering.name)
    if (engineering?.t === 'uphase') return ui.openPhaseStudio(engineering.phase)
    if (engineering) return navigate('studio')
    if (target.menu === 'module' || target.menu === 'em' || target.menu === 'sfc') openEntry(target)
    else navigate('studio')
  }
  const context = (item: Entry, event: React.MouseEvent): void => {
    if (!item.menu) return
    event.preventDefault()
    activate(item)
    setMenu({ kind: item.menu, target: item.name, x: Math.max(0, Math.min(event.clientX, window.innerWidth - 235)),
      y: Math.max(0, Math.min(event.clientY, window.innerHeight - 185)) })
  }
  const editor = (item: Entry): JSX.Element | undefined => editingArea?.original === item.area && item.menu === 'area' && editingArea
    ? <input className="exp-area-editor" aria-label="Area name" autoFocus value={editingArea.value}
        onClick={e => e.stopPropagation()} onFocus={e => e.target.select()}
        onChange={e => setEditingArea({ ...editingArea, value: e.target.value })}
        onBlur={finishAreaRename} onKeyDown={e => {
          e.stopPropagation()
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setEditingArea(null)
        }} /> : undefined
  const renderNode = (item: Entry, depth: number): JSX.Element => {
    const expanded = !!open[item.key]
    const hasBatchCell = aum && item.menu === 'area' && Object.values(cells).some(c => c.area === item.area)
    const canOpen = item.key.startsWith('ctl:') || !!item.children?.length || hasBatchCell || item.key === 'advanced'
    const isController = item.key.startsWith('ctl:')
    return <TreeRow key={item.key} depth={depth} open={expanded} selected={!engineering && item.key === active.key}
      drag={item.template ? { type: TEMPLATE_DRAG, value: item.key }
        : item.menu === 'module' ? { type: DRAG_MODULE, value: item.name }
        : item.menu === 'area' ? { type: 'application/x-bl-area', value: item.name } : undefined}
      drop={isController ? {
        accepts: ['application/x-bl-area', DRAG_MODULE],
        onDrop: (type, tag) => {
          if (type === DRAG_MODULE) alertResult(useLibrary.getState().assignModule(tag, item.name))
          else alertResult(useLibrary.getState().assignArea(tag, item.name))
          activate(item)
        }
      } : item.menu === 'area' || item.menu === 'em' ? {
        accepts: item.menu === 'em' ? [TEMPLATE_DRAG] : [TEMPLATE_DRAG, DRAG_PCELL_CLASS, CLASS_DRAG],
        onDrop: (type, key) => {
          if (type === DRAG_PCELL_CLASS) {
            const r = useBatch.getState().createProcessCell(key, item.name)
            if (alertResult(r)) {
              setOpen(o => ({ ...o, [item.key]: true }))
              browseEngineering({ t: 'cell', name: r.value })
              useBatchUi.getState().setRenaming({ kind: 'cell', name: r.value })
            }
            return
          }
          if (type === CLASS_DRAG) {
            const r = useLibrary.getState().createInstance(key, item.name)
            if (alertResult(r)) useUi.getState().focusExplorer(r.value)
            return
          }
          const source = entries.get(key)?.template
          if (!source || !item.area) return
          activate(item)
          setTemplate(source)
          setNewModuleEm(item.menu === 'em' ? item.name : undefined)
          setCreateArea(item.area)
        }
      } : undefined}
      onToggle={canOpen ? () => toggle(item.key) : undefined}
      icon={item.icon} label={editor(item) ?? <span>{item.name}</span>} sub={item.type}
      dataAttr={{ 'data-node': item.key, 'data-sfc-module': item.menu === 'sfc' ? item.name : undefined,
        'data-equipment-module': item.parentEm }}
      onClick={() => activate(item)} onDoubleClick={item.execute ? () => openEntry(item) : undefined}
      onContextMenu={isController ? e => {
        activate(item)
        setObjectMenu({ label: item.name, x: e.clientX, y: e.clientY, items: [
          { label: 'Download Controller...', onClick: () => setControllerDownload(item.name) },
          { label: 'Properties', onClick: item.execute }
        ] })
      } : item.menu ? e => context(item, e) : undefined}
      onKeyDown={e => {
        if (e.key === 'Enter') openEntry(item)
        else if (e.key === 'ArrowRight' && canOpen && !expanded) toggle(item.key)
        else if (e.key === 'ArrowLeft' && expanded) toggle(item.key)
        else if (e.key === 'ArrowLeft') reveal(entries.get(parents.get(item.key) ?? '') ?? root)
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const sibling = e.key === 'ArrowUp' ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling
          if (sibling instanceof HTMLElement) { sibling.click(); sibling.focus() }
        } else return
        e.preventDefault()
      }}>
      {expanded && item.key === 'advanced' && <EngineeringClasses depth={depth + 1} units={aum}
        sel={engineering} onSelect={browseEngineering} />}
      {expanded && item.key === 'system' && batch && <RecipesTree depth={depth + 1} selection={treeSelection}
        onSelect={s => browseEngineering(s.sel)} />}
      {expanded && item.key === 'library' &&
        <DeviceDefinitionRows depth={depth + 1} selection={io} onSelect={browseIo} />}
      {expanded && isController &&
        <ControllerIo controller={item.name} depth={depth + 1} selection={io} onSelect={browseIo} />}
      {expanded && item.key === 'proplus' && batch && <ExecutiveRows depth={depth + 1} selection={treeSelection}
        onSelect={s => browseEngineering(s.sel)} />}
      {expanded && hasBatchCell && <ProcessCellRows area={item.name} depth={depth + 1} sel={batchSel}
        onSelect={browseEngineering} onModuleSelect={tag => useUi.getState().focusExplorer(tag)}
        moduleSelected={tag => !engineering && active.key === 'mod:' + tag}
        renderModule={(tag, level) => {
          const child = entries.get('mod:' + tag)
          return child && renderNode(child, level)
        }} />}
      {expanded && item.children?.filter(c => !aum || c.menu !== 'module' ||
        (!contained[c.name] && !cellMembers[c.name])).map(child => renderNode(child, depth + 1))}
    </TreeRow>
  }
  const createControl = (): void => {
    setTemplate(undefined)
    setNewModuleEm(target.menu === 'em' ? target.name : undefined)
    setCreateArea(selectedArea)
  }
  const renameInstance = async (tag: string): Promise<void> => {
    const next = await askValue('Module tag', tag)
    if (!next || next === tag) return
    const result = useLibrary.getState().renameInstance(tag, next)
    if (alertResult(result)) useUi.getState().focusExplorer(result.value)
  }
  const canDelete = !io && !engineering && (target.menu === 'em' || (target.menu === 'module' && !BUILTIN_TAGS.has(target.name)))
  const remove = (): void => {
    if (!canDelete || !window.confirm('Delete ' + target.name + '?')) return
    if (target.menu === 'em') deleteEquipmentModule(target.name)
    else if (instances[target.name]) {
      if (!alertResult(useLibrary.getState().deleteInstance(target.name))) return
    } else deleteModule(target.name)
    select(null)
    activate(entries.get(parents.get(target.key) ?? '') ?? root)
  }
  const lookUp = (key: string): void => reveal(entries.get(key) ?? root)
  const newItems = [
    { label: 'Area', onClick: newArea },
    { label: 'Control Module…', onClick: createControl },
    { label: 'Equipment Module…', onClick: () => setCreateEmArea(selectedArea) }
  ]
  const findItem = (): void => setFind('')
  const closeForm = (): void => {
    setCreateArea(null)
    setNewModuleEm(undefined)
    setTemplate(undefined)
    const key = useUi.getState().selectedTag
    if (key && useStore.getState().modules[key] && key !== selectedTag) {
      setCurrent('mod:' + key)
      setSetupView('modules')
    }
  }
  const disabled = 'Unavailable for this selection'
  return (
    <div className="display explorer dvx" onKeyDown={e => {
      if (e.key === 'F1') { e.preventDefault(); setHelp(true) }
      if (e.key === 'Escape') setMenu(null)
      if (e.ctrlKey && e.key === 'f') { e.preventDefault(); findItem() }
    }}>
      <div className="dvx-title"><DvIcon kind="database" /><span>Exploring DeltaV</span></div>
      <DvMenuBar menus={[
        { label: 'File', items: [
          { label: 'New', submenu: newItems },
          { label: 'Connect to Server', onClick: () => {
            const error = useSystem.getState().connectServer()
            if (error) window.alert(error)
          } },
          { label: 'Export / Import…', onClick: () => lookUp('export') },
          { label: 'Exit', onClick: () => useWindows.getState().close('explorer') }
        ] },
        { label: 'Edit', items: [
          { label: 'Find…', onClick: findItem },
          { label: 'Rename', disabled: target.menu !== 'area' && !instances[target.name] ? disabled : undefined, onClick: () => {
            if (instances[target.name]) { void renameInstance(target.name); return }
            reveal(target); setEditingArea({ original: target.name, value: target.name })
          } },
          { label: 'Delete', disabled: canDelete ? undefined : disabled, onClick: remove }
        ] },
        { label: 'View', items: [
          { label: 'Up One Level', onClick: () => lookUp(parents.get(current) ?? 'root') },
          { label: 'Control Strategies', onClick: () => lookUp('strategies') },
          { label: 'Physical Network', onClick: () => lookUp('network') },
          { label: 'Collapse All', onClick: () => { setOpen({ root: true }); activate(root) } }
        ] },
        { label: 'Object', items: [
          { label: 'New', submenu: newItems },
          { label: 'Open', onClick: () => openEntry(target) },
          { label: 'Properties…', onClick: () => reveal(target) },
          { label: 'Open Faceplate', disabled: target.menu !== 'module' ? disabled : undefined,
            onClick: () => openFaceplate(target.name) }
        ] },
        { label: 'Applications', items: [
          { label: 'Control Studio', onClick: launchStudio },
          { label: 'Recipe Studio', onClick: () => navigate('recipestudio') },
          { label: 'Batch Operator Interface', onClick: () => navigate('boi') },
          { label: 'Batch Application Manager', onClick: () => navigate('batchmgr') },
          { label: 'Batch History View', onClick: () => navigate('histview') },
          { label: 'Batch Operator', onClick: () => navigate('batch') },
          { label: 'SFC Charts', onClick: () => navigate('sfc') },
          { label: 'Display Builder', onClick: () => navigate('builder') },
          { label: 'Event Journal', onClick: () => navigate('journal') }
        ] },
        { label: 'Tools', items: [
          { label: 'Version Control...', onClick: () => useVcUi.getState().open({ t: 'config' }) },
          { label: 'Create or Restore Snapshot...', onClick: () => useVcUi.getState().open({ t: 'snapshot' }) },
          { label: 'Recipe Authorization...', onClick: () => useVcUi.getState().open({ t: 'signers' }) },
          { label: 'Batch Historian Properties...', onClick: () => useHistUi.getState().open() },
          { label: 'Campaign Manager Properties...', onClick: () => useCampUi.getState().open('props') },
          { label: 'Campaign Client Configuration...', onClick: () => useCampUi.getState().open('clientConfig') },
          { label: 'User Manager', onClick: () => navigate('users') },
          { label: 'System Preferences', onClick: () => navigate('system') },
          { label: 'I/O Configuration', onClick: () => navigate('hardware') }
        ] },
        { label: 'Help', items: [{ label: 'Using Explorer', onClick: () => setHelp(true) }] }
      ]} />
      <div className="dvx-toolbar">
        <button className="dvx-address" onClick={findItem} title="Find a container or module">
          {active.icon}<span>{active.name}</span><span className="dvx-address-arrow">▾</span>
        </button>
        <DvToolButton label="New Area" icon="newArea" onClick={newArea} />
        <DvToolButton label="New Control Module" icon="newModule" onClick={createControl} />
        <DvToolButton label="New Equipment Module" icon="newEm" onClick={() => setCreateEmArea(selectedArea)} />
        <span className="dvx-tsep" />
        <DvToolButton label="Cut" icon="cut" disabled />
        <DvToolButton label="Copy" icon="copy" disabled />
        <DvToolButton label="Paste" icon="paste" disabled />
        <span className="dvx-tsep" />
        <DvToolButton label="Delete" icon="delete" disabled={!canDelete} onClick={remove} />
        <span className="dvx-tsep" />
        <button className="dvx-tool" title="Control Studio" aria-label="Control Studio"
          onClick={launchStudio}>
          <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden>
            <circle cx={5.5} cy={5} r={3.2} fill="#d23b2e" stroke="#611710" strokeWidth={0.7} />
            <circle cx={10.8} cy={5.5} r={3.2} fill="#3fae3a" stroke="#185216" strokeWidth={0.7} />
            <circle cx={8} cy={10.5} r={3.2} fill="#2f5fd0" stroke="#142b68" strokeWidth={0.7} />
          </svg>
        </button>
        <button className="dvx-tool" title="DeltaV Operate (Run)" aria-label="DeltaV Operate (Run)" onClick={() => navigate('overview')}>
          <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden><rect x={1} y={2} width={6} height={9} fill="#c0452f" stroke="#3f444b" /><rect x={9} y={2} width={6} height={9} fill="#34338c" stroke="#3f444b" /><path d="M2,14 H14" stroke="#3f444b" strokeWidth={1.5} /></svg>
        </button>
        <button className="dvx-tool" title="DeltaV Operate (Configure)" aria-label="DeltaV Operate (Configure)" onClick={() => navigate('builder')}>
          <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden><rect x={1} y={1} width={14} height={14} fill="#fff" stroke="#3f444b" /><path d="M1,5 H15 M5,5 V15 M9,9 H15" stroke="#4f6fa8" strokeWidth={1.2} /></svg>
        </button>
        <button className="dvx-tool" title="Diagnostics" aria-label="Diagnostics" onClick={() => navigate('hardware')}>
          <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden><rect x={1} y={2} width={14} height={12} fill="#111" stroke="#3f444b" /><path d="M2,9 H5 L7,4 L9,12 L11,7 H14" stroke="#37d36b" strokeWidth={1.4} fill="none" /></svg>
        </button>
        <span className="dvx-tsep" />
        <DvToolButton label="Large Icons" icon="large" disabled />
        <DvToolButton label="Small Icons" icon="small" disabled />
        <DvToolButton label="List" icon="list" disabled />
        <DvToolButton label="Details" icon="details" pressed />
        <span className="dvx-tsep" />
        <DvToolButton label="Lock Key (User Manager)" icon="lockKey" onClick={() => navigate('users')} />
        <span className="dvx-tsep" />
        <DvToolButton label="I/O Configuration" icon="ioConfig" onClick={() => navigate('hardware')} />
      </div>
      <div className="dvx-panes">
        <div className="explorer-tree" style={{ flex: '0 0 min(' + treeWidth + 'px, 64%)' }}>
          <div className="dvx-pane-head">All Containers</div>
          <div className="dvx-tree" role="tree" aria-label="All Containers">
            {renderNode(root, 0)}
          </div>
        </div>
        <PaneResizer axis="x" sign={1} value={treeWidth} min={180} max={960}
          onChange={setTreeWidth} label="Resize explorer tree" />
        <div className="explorer-detail">
          <div className="dvx-pane-head">Contents of '{io ? io.label : batchSel ? batchLabel(batchSel) : (engineering && 'name' in engineering && engineering.name) || active.name}'</div>
          <div className="dvx-detail-body">
          {io?.kind === 'fieldbus' ? <FieldbusDetail id={io.id} />
            : io?.kind === 'serial' ? <SerialDetail id={io.id} onSelect={browseIo} />
            : batchSel ? <BatchDetail sel={batchSel} onSelect={browseEngineering} />
            : engineering?.t === 'cmClass' ? <ClassReferences name={engineering.name} />
            : engineering?.t === 'cmCategory' || active.key === 'advanced' ?
              <div className="exp-empty">Expand the library folders. Right-click a category to create a class.
                Drag a control module class or process cell class to a plant area.</div>
            : selected && instances[selected.tag] ? <>
              <label className="dvx-actions">Controller
                <select value={assignments[selected.tag] ?? ''} onChange={e =>
                  alertResult(useLibrary.getState().assignModule(selected.tag, e.target.value || null))}>
                  <option value="">Unassigned</option>
                  {Object.keys(controllers).map(tag => <option key={tag}>{tag}</option>)}
                </select>
              </label>
              <InstanceContents tag={selected.tag} />
            </> : active.children && !active.view ? (
            <div className="dvx-contents">
              {active.key === 'network' && <div className="dvx-actions">
                <button className="tbtn sm" onClick={() => navigate('hardware')}>Open Physical Network</button>
              </div>}
              {active.key === 'recipes' && <div className="dvx-actions">
                <button className="tbtn sm" onClick={() => navigate('batch')}>Open Batch Operator</button>
              </div>}
              {active.menu === 'em' && <div className="dvx-actions">
                <button className="tbtn sm" onClick={() => openEntry(active)}>Open with Control Studio</button>
                <button className="tbtn sm" onClick={() => {
                  setTemplate(undefined)
                  setNewModuleEm(active.name)
                  setCreateArea(active.area ?? selectedArea)
                }}>New Control Module…</button>
              </div>}
              <ContentsList key={active.key} empty="This container is empty."
                rows={active.children.map(item => ({
                  key: item.key, name: item.name, type: item.type, icon: item.icon,
                  data: { 'data-contents-node': item.key },
                  nameEditor: item.menu === 'em' || item.menu === 'module' ? <>
                    <span>{item.name}</span>
                    <button type="button" className="dvx-open-studio" aria-label={'Open ' + item.name + ' with Control Studio'}
                      onKeyDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
                      onClick={e => { e.stopPropagation(); setPicked(item.key); item.execute?.() }}>
                      <ModuleIcon kind={item.menu === 'em' ? 'equipment' : 'control'} size={14} />
                      Open with Control Studio
                    </button>
                  </> : undefined,
                  drag: item.template ? { type: TEMPLATE_DRAG, value: item.key } : undefined,
                  onClick: () => setPicked(item.key), onOpen: () => openEntry(item),
                  onContextMenu: item.menu ? e => context(item, e) : undefined
                }))}
                extraColumn={active.area ? { title: 'Status', value: row => {
                  const item = entries.get(row.key)
                  const alarm = item?.menu === 'module' && moduleAlarm(item.name, alarms)
                  return item?.status && <span style={{ color: item.status.color }}>
                    {item.status.text} {alarm && <b className={'exp-alm ' + alarm.priority.toLowerCase()}>●</b>}
                  </span>
                } } : undefined}
              />
            </div>
          ) : active.execute && !active.menu ? (
            <div className="dvx-actions">
              <button className="tbtn sm" onClick={active.execute}>
                {active.key.startsWith('ctl:') ? 'Open Physical Network' :
                  active.key.startsWith('recipe:') ? 'Open Recipe Studio' : 'New Control Module…'}
              </button>
              {active.key.startsWith('ctl:') && <button className="tbtn sm" onClick={() => setControllerDownload(active.name)}>Download Controller…</button>}
              <span>{active.type}</span>
            </div>
          ) : <>
          {(active.menu === 'module' || active.menu === 'sfc') &&
            <DownloadStatusIndicator tag={active.name} controls />}
        {setupView === 'virtualIo' ? <VirtualIoPanel /> : setupView === 'alarmPriorities' ? <AlarmPrioritiesPanel /> : setupView === 'hierarchy' ? <HierarchyPanel /> : setupView === 'licensing' ? <LicensingProperties /> : setupView === 'export' ? (
          <ExportImportPanel initialNamedSet={selectedNamedSet} />
        ) : setupView === 'signatures' ? (
          <SignatureSetupPanel />
        ) : setupView === 'securityParameter' ? (
          <SecurityPropertiesPanel kind="parameter" />
        ) : setupView === 'securityField' ? (
          <SecurityPropertiesPanel kind="field" />
        ) : setupView === 'securityFunction' ? (
          <SecurityPropertiesPanel kind="function" />
        ) : setupView === 'namedSets' ? (
          <NamedSetControls selected={selectedNamedSet} onSelect={setSelectedNamedSet}
            createRequest={namedSetCreateRequest} propertiesRequest={namedSetPropertiesRequest}
            onRequestsHandled={() => { setNamedSetCreateRequest(0); setNamedSetPropertiesRequest(null) }} />
        ) : setupView === 'alarmTypes' ? (
          <CustomAlarmTypeControls selected={selectedAlarmType} onSelect={setSelectedAlarmType}
            createRequest={alarmTypeCreateRequest} onRequestsHandled={() => setAlarmTypeCreateRequest(0)} />
        ) : setupView === 'conditionAlarms' ? (
          <ConditionDelayAlarmControls selected={selectedConditionAlarm} onSelect={setSelectedConditionAlarm}
            createRequest={conditionAlarmCreateRequest} onRequestsHandled={() => setConditionAlarmCreateRequest(0)} />
        ) : selectedSfc ? (
          <div className="exp-props">
            <div className="exp-props-head">
              <b>{selectedSfc.name}</b><span>Sequential Function Chart · {selectedSfc.area}</span>
              <div className="exp-props-actions">
                <button className="tbtn sm" onClick={() => openSfc(selectedSfc.name)}>Open SFC</button>
              </div>
            </div>
            <SfcLifecycleControls name={selectedSfc.name} />
          </div>
        ) : !selected ? (
          <div className="exp-empty">Select a control module to view its properties.</div>
        ) : (
          <ModuleProperties module={selected} onStudio={() => openStudio(selected.tag)} onFaceplate={() => openFaceplate(selected.tag)} />
        )}
          </>}
          </div>
        </div>
      </div>
      <div className="dvx-status"><span>For Help, press F1</span><span>{root.name}</span></div>
      {createArea && <SimulatorDialog label="New Control Module" className="dvx-dialog" onClose={closeForm}>
        <NewModuleForm initialArea={createArea} initialEquipment={newModuleEm} initialTemplate={template}
          onDone={closeForm} />
      </SimulatorDialog>}
      {createEmArea && <SimulatorDialog label="New Equipment Module" className="dvx-dialog"
        onClose={() => setCreateEmArea(null)}>
        <NewEquipmentModuleForm initialArea={createEmArea} onDone={() => setCreateEmArea(null)} />
      </SimulatorDialog>}
      {find !== null && <SimulatorDialog label="Find" className="dvx-dialog" onClose={() => setFind(null)}>
        <label>Find in BatchLive
          <input autoFocus type="search" value={find} onChange={e => setFind(e.target.value)} />
        </label>
        <div className="dvx-find">
          {engineeringEntries(batch, aum).filter(item => (item.name + ' ' + item.type).toLowerCase()
            .includes(find.toLowerCase())).map(item =>
            <button key={item.type + '/' + item.name} onClick={() => {
              setFind(null)
              browseEngineering(item.selection)
              setOpen(o => ({ ...o, library: true, advanced: true }))
            }}>
              {item.name} · {item.type}
            </button>)}
          {[...entries.values()].filter(item => (item.name + ' ' + item.type).toLowerCase()
            .includes(find.toLowerCase())).map(item =>
            <button key={item.key} onClick={() => { setFind(null); reveal(item) }}>
              {item.icon} {item.name} · {item.type}
            </button>)}
        </div>
        <button className="tbtn sm" onClick={() => setFind(null)}>Close</button>
      </SimulatorDialog>}
      {help && <SimulatorDialog label="Using Explorer" className="dvx-dialog" onClose={() => setHelp(false)}>
        <h3>Exploring DeltaV</h3>
        <p>Select a container to see its contents. Expand a branch with + or double-click it.</p>
        <p>Double-click an equipment or control module to open Control Studio. Use + to expand equipment in place. Right-click a control module for its faceplate or properties.</p>
        <p>Press Ctrl+F to find an item. Choose a Library template to create a module in a site area.</p>
        <button className="tbtn sm" onClick={() => setHelp(false)}>Close</button>
      </SimulatorDialog>}
      {objectMenu && <ContextMenu menu={objectMenu} onClose={() => setObjectMenu(null)} />}
      {controllerDownload && <ControllerDownloadDialog controller={controllerDownload} onClose={() => setControllerDownload(null)} />}
      {menu && (
        <div className="ctx-menu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.stopPropagation()}>
          {menu.kind === 'namedSets' ? (
            <>
              <div className="ctx-label">Named Sets</div>
              <button className="ctx-item" onClick={() => {
                setNamedSetCreateRequest(value => value + 1); setMenu(null)
              }}>New Named Set...</button>
            </>
          ) : menu.kind === 'namedSet' ? (
            <>
              <div className="ctx-label">{menu.target}</div>
              <button className="ctx-item" onClick={() => {
                setNamedSetPropertiesRequest(previous => ({ name: menu.target, serial: (previous?.serial ?? 0) + 1 }))
                setMenu(null)
              }}>Properties...</button>
              <button className="ctx-item" onClick={() => { lookUp('export'); setMenu(null) }}>Export...</button>
            </>
          ) : menu.kind === 'strategies' ? (
            <>
              <div className="ctx-label">Control Strategies</div>
              <button className="ctx-item" onClick={newArea}>New Area</button>
              <button className="ctx-item" onClick={() => { lookUp('export'); setMenu(null) }}>Export...</button>
            </>
          ) : menu.kind === 'area' ? (
            <>
              <div className="ctx-label">{menu.target}</div>
              <button className="ctx-item" onClick={() => {
                setEditingArea({ original: menu.target, value: menu.target })
                setMenu(null)
              }}>Rename</button>
              <div className="ctx-parent">New ▸</div>
              <button
                className="ctx-item ctx-sub"
                onClick={() => {
                  setNewModuleEm(undefined)
                  setCreateArea(menu.target)
                  setMenu(null)
                }}
              >
                Control Module…
              </button>
              <button
                className="ctx-item ctx-sub"
                onClick={() => {
                  setCreateEmArea(menu.target)
                  setMenu(null)
                }}
              >
                Equipment Module…
              </button>
            </>
          ) : menu.kind === 'sfc' ? (
            <>
              <div className="ctx-label">{menu.target}</div>
              <button className="ctx-item" onClick={() => { openSfc(menu.target); setMenu(null) }}>Open SFC</button>
            </>
          ) : menu.kind === 'em' ? (
            <>
              <div className="ctx-label">{menu.target}</div>
              <button className="ctx-item" onClick={() => { openStudio(menu.target, 'equipment'); setMenu(null) }}>
                Open with Control Studio
              </button>
              <button
                className="ctx-item"
                onClick={() => {
                  const em = equipment[menu.target]
                  setNewModuleEm(menu.target)
                  setCreateArea(em?.area ?? 'FEED')
                  setMenu(null)
                }}
              >
                New ▸ Control Module…
              </button>
              <button
                className="ctx-item danger"
                onClick={() => {
                  remove()
                  setMenu(null)
                }}
              >
                Delete Equipment Module
              </button>
            </>
          ) : (
            <>
              <div className="ctx-label">{menu.target}</div>
              <button
                className="ctx-item"
                onClick={() => {
                  openStudio(menu.target)
                  setMenu(null)
                }}
              >
                Open with Control Studio
              </button>
              <button
                className="ctx-item"
                onClick={() => {
                  openFaceplate(menu.target)
                  setMenu(null)
                }}
              >
                Open Faceplate
              </button>
              <button className="ctx-item" onClick={() => setMenu(null)}>Properties…</button>
              {instances[menu.target] && <button className="ctx-item" onClick={() => {
                setMenu(null)
                void renameInstance(menu.target)
              }}>Rename...</button>}
              {vcMenuItems('Module:' + menu.target).map(action => action.separator ? null :
                <button className="ctx-item" key={action.label} disabled={!!action.disabled} title={action.disabled}
                  onClick={() => { setMenu(null); action.onClick?.() }}>{action.label}</button>)}
              {!BUILTIN_TAGS.has(menu.target) && (
                <button
                  className="ctx-item danger"
                  onClick={() => {
                    remove()
                    setMenu(null)
                  }}
                >
                  Delete
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

function ModuleProperties({
  module: m,
  onStudio,
  onFaceplate
}: {
  module: AnyModule
  onStudio: () => void
  onFaceplate: () => void
}): JSX.Element {
  const setAlarmLimit = useStore((s) => s.setAlarmLimit)
  const writeAlarmField = useStore((s) => s.writeAlarmField)
  const activeAlarms = useStore((s) => s.alarms)
  const deleteModule = useStore((s) => s.deleteModule)
  const equipment = useStore((s) => s.equipment)
  const setModuleEquipment = useStore((s) => s.setModuleEquipment)
  const select = useUi((s) => s.select)
  const builtin = BUILTIN_TAGS.has(m.tag)
  const emsInArea = Object.values(equipment).filter((em) => em.area === m.area)
  const rows: [string, string][] = [
    ['Tag', m.tag],
    ['Description', m.description],
    ['Type', m.type],
    ['Area', m.area]
  ]
  if (m.type === 'PID') {
    rows.push(
      ['Mode', m.mode],
      ['PV', `${fmt(m.pv, m.decimals)} ${m.unit}`],
      ['SP', `${fmt(m.sp, m.decimals)} ${m.unit}`],
      ['OUT', `${fmt(m.out, 1)} %`],
      ['Range', `${fmt(m.pvMin, 0)} – ${fmt(m.pvMax, 0)} ${m.unit}`],
      ['Gain / Reset / Rate', `${m.gain} / ${m.reset}s / ${m.rate}s`],
      ['Acting', m.direct ? 'Direct' : 'Reverse']
    )
    if (m.casSource) rows.push(['Cascade Source', m.casSource])
  } else if (m.type === 'AI') {
    rows.push(['PV', `${fmt(m.pv, m.decimals)} ${m.unit}`], ['Range', `${fmt(m.pvMin, 0)} – ${fmt(m.pvMax, 0)} ${m.unit}`])
  } else if (m.type === 'AO') {
    rows.push(['Mode Target / Actual', `${m.mode} / ${m.actualMode}`],
      ['SP', `${fmt(m.sp, m.decimals)} ${m.unit}`], ['Applied output', `${fmt(m.out, 1)} %`],
      ['PV_SCALE', `${m.pvMin} - ${m.pvMax} ${m.unit}`], ['Quality', m.bad ? 'Bad' : 'Good'])
  } else if (m.type === 'MOTOR') {
    rows.push(
      ['State', m.fault ? 'FAULT' : m.running ? 'RUNNING' : 'STOPPED'],
      ['Commanded', m.commanded ? 'START' : 'STOP'],
      ['Interlock', m.interlock ? 'ACTIVE' : 'clear'],
      ['Runtime', `${fmt(m.runtimeHrs, 1)} h`]
    )
  } else if (m.type === 'VALVE') {
    rows.push(
      ['State', m.fault ? 'FAULT' : m.open ? 'OPEN' : 'CLOSED'],
      ['Commanded', m.commandedOpen ? 'OPEN' : 'CLOSE'],
      ['Interlock', m.interlock ? 'ACTIVE' : 'clear']
    )
  } else if (m.type === 'FB') {
    rows.push(
      ['Block', m.fbType],
      ['IN1', m.in1.kind === 'const' ? `${m.in1.value}` : m.in1.tag ?? ''],
      ['IN2', m.in2.kind === 'const' ? `${m.in2.value}` : m.in2.tag ?? ''],
      ['OUT', `${fmt(m.out, 3)}`]
    )
  } else {
    rows.push(['State', m.state ? m.activeDescriptor : m.inactiveDescriptor])
  }

  return (
    <div className="exp-props">
      <div className="exp-props-head">
        <b>{m.tag}</b>
        <span>{m.description}</span>
        <div className="exp-props-actions">
          <button className="tbtn sm" onClick={onStudio}>
            Control Studio
          </button>
          <button className="tbtn sm" onClick={onFaceplate}>
            Faceplate
          </button>
          {!builtin && (
            <button
              className="tbtn sm danger"
              onClick={() => {
                deleteModule(m.tag)
                select(null)
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>
      <div className="fp-row" style={{ padding: '4px 12px' }}>
        <span className="fp-label">Equipment Module</span>
        <select
          className="exp-alm-select"
          value={m.equipmentModule ?? ''}
          onChange={(e) => setModuleEquipment(m.tag, e.target.value || null)}
        >
          <option value="">(Unassigned)</option>
          {emsInArea.map((em) => (
            <option key={em.tag} value={em.tag}>
              {em.tag}
            </option>
          ))}
        </select>
      </div>
      <table className="exp-props-table">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="k">{k}</td>
              <td className="v">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ModuleDisplayControls tag={m.tag} />
      <ModuleScanControls tag={m.tag} />
      {m.type === 'PID' && <RemoteHostPanel tag={m.tag} />}
      <div className="exp-props-alarms">
        <div className="exp-props-subhead">Configured Alarms</div>
        {m.alarms.length === 0 ? (
          <div className="exp-empty sm">No alarms configured</div>
        ) : (
          <table className="exp-alm-cfg">
            <thead>
              <tr>
                <th>En</th>
                <th>Condition</th>
                <th>Limit</th>
                <th>Priority</th>
                <th>Rank</th>
                <th>Ack</th>
              </tr>
            </thead>
            <tbody>
              {m.alarms.map((a) => {
                const unacked = activeAlarms.some(
                  (al) => al.moduleTag === m.tag && al.type === a.type && al.active && !al.acknowledged
                )
                return (
                <tr key={a.type}>
                  <td>
                    <input
                      type="checkbox"
                      checked={a.enabled}
                      onChange={(e) => setAlarmLimit(m.tag, a.type, { enabled: e.target.checked })}
                    />
                  </td>
                  <td>
                    <span className={'prio-chip ' + a.priority.toLowerCase()} />
                    {a.label}
                  </td>
                  <td>
                    {a.limit !== undefined ? (
                      <input
                        className="exp-alm-input"
                        type="number"
                        value={a.limit}
                        onChange={(e) => setAlarmLimit(m.tag, a.type, { limit: Number(e.target.value) })}
                      />
                    ) : (
                      <span style={{ color: 'var(--dv-text-mute)' }}>—</span>
                    )}
                  </td>
                  <td>
                    <select
                      className="exp-alm-select"
                      value={a.priority}
                      onChange={(e) =>
                        setAlarmLimit(m.tag, a.type, { priority: e.target.value as AlarmPriority })
                      }
                    >
                      <option value="CRITICAL">CRITICAL</option>
                      <option value="WARNING">WARNING</option>
                      <option value="ADVISORY">ADVISORY</option>
                    </select>
                  </td>
                  <td>
                    <input
                      className="exp-alm-input"
                      aria-label={`${m.tag} ${a.type} priority rank`}
                      type="number"
                      min={3}
                      max={15}
                      step={1}
                      placeholder={String(priorityRank(a.priority))}
                      value={a.rank ?? ''}
                      onChange={(e) =>
                        setAlarmLimit(m.tag, a.type, { rank: e.target.value.trim() ? Number(e.target.value) : null })
                      }
                    />
                  </td>
                  <td>
                    <button
                      className="tbtn sm"
                      disabled={!unacked}
                      title={`DV09-043 MACK: write ${alarmFieldPath(m.tag, a.type, 'MACK')} = true`}
                      onClick={() => writeAlarmField(alarmFieldPath(m.tag, a.type, 'MACK'), true)}
                    >
                      MACK
                    </button>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

export function NewControlModuleDialog({ initialArea, initialEquipment, onClose }: {
  initialArea: string; initialEquipment?: string; onClose: () => void
}): JSX.Element {
  return <SimulatorDialog className="module-download-dialog" label="New Control Module" onClose={onClose}>
    <NewModuleForm initialArea={initialArea} initialEquipment={initialEquipment} onDone={onClose} openCreated />
  </SimulatorDialog>
}

function NewModuleForm({
  onDone,
  initialArea,
  initialEquipment,
  initialTemplate,
  openCreated = false
}: {
  onDone: () => void
  initialArea: string
  initialEquipment?: string
  initialTemplate?: PaletteItem
  openCreated?: boolean
}): JSX.Element {
  const createModule = useStore((s) => s.createModule)
  const areas = useStore((s) => s.areas)
  const modules = useStore((s) => s.modules)
  const sfcs = useStore(s => s.sfcs)
  const equipment = useStore((s) => s.equipment)
  const select = useUi((s) => s.select)
  const [tag, setTag] = useState('')
  const [type, setType] = useState<ModuleType>(initialTemplate?.create.type ?? 'PID')
  const [algorithm, setAlgorithm] = useState<'FBD' | 'SFC'>('FBD')
  const [fbType, setFbType] = useState<FbBlockType>(initialTemplate?.create.type === 'FB' ? initialTemplate.create.fbType : 'ADD')
  const [description, setDescription] = useState('')
  const [area, setArea] = useState(initialArea)
  const [em, setEm] = useState(initialEquipment ?? '')
  const [unit, setUnit] = useState('%')
  const [pvMin, setPvMin] = useState(0)
  const [pvMax, setPvMax] = useState(100)
  const [pidTemplate, setPidTemplate] = useState<'CUSTOM' | 'PID_LOOP'>('CUSTOM')
  const [motorTemplate, setMotorTemplate] = useState(false)

  const analog = algorithm === 'FBD' && (type === 'PID' || type === 'AI' || type === 'AO')
  const normTag = tag.trim().toUpperCase()
  const nameError = moduleNameError(normTag)
  const exists = normTag.length > 0 && !!(modules[normTag] || sfcs[normTag])
  const areaExists = areas.includes(area)
  const valid = !nameError && !exists && areaExists
  const emsInArea = Object.values(equipment).filter((e) => e.area === area)

  const submit = (): void => {
    if (!valid) return
    if (algorithm === 'SFC') {
      if (!useStore.getState().createSfc(normTag, area, {
        managed: true, description: description.trim() || normTag, equipmentModule: em || undefined
      })) return
      onDone()
      useUi.getState().openSfc(normTag)
      return
    }
    const spec: NewModuleSpec = {
      tag: normTag,
      type,
      fbType: type === 'FB' ? fbType : undefined,
      description: description.trim() || normTag,
      area,
      equipmentModule: em || undefined,
      unit: analog ? unit : undefined,
      pvMin: analog ? pvMin : undefined,
      pvMax: analog ? pvMax : undefined,
      templateId: type === 'PID' && pidTemplate === 'PID_LOOP' ? 'PID_LOOP' : undefined
    }
    if (type === 'MOTOR' && motorTemplate) {
      if (!useStore.getState().createMotorTemplate(normTag, area, spec.description)) return
      if (em) useStore.getState().setModuleEquipment(normTag, em)
      select(normTag)
      onDone()
      useUi.getState().openStudio(normTag)
      return
    }
    if (!createModule(spec)) return
    select(normTag)
    onDone()
    if (openCreated) useUi.getState().openStudio(normTag)
  }

  return (
    <div className="exp-newmod">
      <div className="exp-newmod-title">Create Control Module</div>
      <label>
        Tag
        <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. FIC-102" />
      </label>
      <label>
        Algorithm Type
        <select aria-label="New module algorithm type" value={algorithm} onChange={e => setAlgorithm(e.target.value === 'SFC' ? 'SFC' : 'FBD')}>
          <option value="FBD">Function Block Diagram</option>
          <option value="SFC">Sequential Function Chart</option>
        </select>
      </label>
      {algorithm === 'FBD' && <label>
        Type
        <select value={type} onChange={(e) => setType(e.target.value as ModuleType)}>
          <option value="PID">PID — Control Loop</option>
          <option value="AI">AI — Indicator</option>
          <option value="AO">AO — Analog Output</option>
          <option value="MOTOR">MOTOR</option>
          <option value="VALVE">VALVE (on/off)</option>
          <option value="DI">DI — Discrete Input</option>
          <option value="DO">DO — Discrete Output</option>
          <option value="FB">FB — Math/Logic/Timer Block</option>
        </select>
      </label>}
      {algorithm === 'FBD' && type === 'MOTOR' && <label>Module template
        <select aria-label="Motor module template" value={motorTemplate ? 'MTR-11_ILOCK' : 'LIVE'} onChange={e => setMotorTemplate(e.target.value === 'MTR-11_ILOCK')}>
          <option value="LIVE">Live standalone motor (existing behavior)</option>
          <option value="MTR-11_ILOCK">Library / Motors-2State / MTR-11_ILOCK - owned two-condition strategy</option>
        </select>
      </label>}
      {algorithm === 'FBD' && type === 'PID' && <label>Module template
        <select aria-label="PID module template" value={pidTemplate} onChange={e => setPidTemplate(e.target.value === 'PID_LOOP' ? 'PID_LOOP' : 'CUSTOM')}>
          <option value="CUSTOM">Standard PID</option>
          <option value="PID_LOOP">Library / Regulatory Control / PID_LOOP (DV-09)</option>
        </select>
      </label>}
      {algorithm === 'FBD' && type === 'FB' && (
        <label>
          Block
          <select value={fbType} onChange={(e) => setFbType(e.target.value as FbBlockType)}>
            <optgroup label="I/O Blocks">
              <option value="ALARM">ALARM — Alarm Detection</option>
              <option value="MAI">MAI — Multiplexed Analog Input</option>
              <option value="FFMDI">FFMDI — Multiple Discrete Input</option>
              <option value="FFMDO">FFMDO — Multiple Discrete Output</option>
              <option value="PIN">PIN — Pulse Input</option>
            </optgroup>
            <optgroup label="Math Blocks">
              <option value="ABS">ABS — Absolute Value</option>
              <option value="ADD">ADD — Add</option>
              <option value="ARITH">ARITH — Arithmetic</option>
              <option value="CMP">CMP — Comparator</option>
              <option value="DIV">DIV — Divide</option>
              <option value="INT">INT — Integrator</option>
              <option value="MLTY">MLTY — Multiply</option>
              <option value="SUB">SUB — Subtract</option>
            </optgroup>
            <optgroup label="Timer/Counter Blocks">
              <option value="CTR">CTR — Counter</option>
              <option value="DTE">DTE — Date Time Event</option>
              <option value="OND">OND — On-Delay Timer</option>
              <option value="OFFD">OFFD — Off-Delay Timer</option>
              <option value="RET">RET — Retentive Timer</option>
              <option value="TP">TP — Timed Pulse</option>
            </optgroup>
            <optgroup label="Logical Blocks">
              <option value="ACT">ACT — Action</option>
              <option value="AND">AND</option>
              <option value="BDE">BDE — Bi-directional Edge Trigger</option>
              <option value="BFI">BFI — Boolean Fan Input</option>
              <option value="BFO">BFO — Boolean Fan Output</option>
              <option value="CND">CND — Condition</option>
              <option value="MLTX">MLTX — Multiplexer</option>
              <option value="NDE">NDE — Negative Edge Trigger</option>
              <option value="NOT">NOT</option>
              <option value="OR">OR</option>
              <option value="PDE">PDE — Positive Edge Trigger</option>
              <option value="RS">RS — Reset/Set Flip-flop</option>
              <option value="SR">SR — Set/Reset Flip-flop</option>
            </optgroup>
            <optgroup label="Analog Control Blocks">
              <option value="BG">BG — Bias/Gain</option>
              <option value="CALC">CALC — Calculation/Logic</option>
              <option value="CTLSL">CTLSL — Control Selector</option>
              <option value="DT">DT — Deadtime</option>
              <option value="FLTR">FLTR — Filter</option>
              <option value="INSEL">INSEL — Input Selector</option>
              <option value="ISELX">ISELX — Input Selector Extended</option>
              <option value="LE">LE — Lab Entry</option>
              <option value="LL">LL — Lead/Lag</option>
              <option value="LIM">LIM — Limit</option>
              <option value="MANLD">MANLD — Manual Loader</option>
              <option value="RAMP">RAMP — Ramp</option>
              <option value="RTLM">RTLM — Rate Limit</option>
              <option value="RTO">RTO — Ratio</option>
              <option value="SCLR">SCLR — Scaler</option>
              <option value="SGCR">SGCR — Signal Characterizer</option>
              <option value="SGGN">SGGN — Signal Generator</option>
              <option value="SGSL">SGSL — Signal Selector</option>
              <option value="SPLTR">SPLTR — Splitter</option>
            </optgroup>
          </select>
        </label>
      )}
      <label>
        Description
        <input aria-label="New module description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" />
      </label>
      <label>
        Area
        <select
          value={area}
          onChange={(e) => {
            setArea(e.target.value)
            setEm('')
          }}
        >
          {!areaExists && <option value={area}>{area} (no longer exists)</option>}
          {areas.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>
        Equipment Module
        <select aria-label="New module Equipment Module" value={em} onChange={(e) => setEm(e.target.value)}>
          <option value="">(Unassigned)</option>
          {emsInArea.map((e) => (
            <option key={e.tag} value={e.tag}>
              {e.tag}
            </option>
          ))}
        </select>
      </label>
      {algorithm === 'SFC' && <p className="traditional-note">Creates an empty Offline SFC in the selected area; Save and Download are required before execution.
        Description and Equipment Module membership are saved configuration; edits do not execute actions.
        Native templates, palette and restart workflows are not yet implemented.</p>}
      {analog && (
        <div className="exp-newmod-range">
          <label>
            Unit
            <input value={pidTemplate === 'PID_LOOP' ? 'GPM' : unit} disabled={pidTemplate === 'PID_LOOP'} onChange={(e) => setUnit(e.target.value)} />
          </label>
          <label>
            Min
            <input type="number" value={pidTemplate === 'PID_LOOP' ? 0 : pvMin} disabled={pidTemplate === 'PID_LOOP'} onChange={(e) => setPvMin(Number(e.target.value))} />
          </label>
          <label>
            Max
            <input type="number" value={pidTemplate === 'PID_LOOP' ? 100 : pvMax} disabled={pidTemplate === 'PID_LOOP'} onChange={(e) => setPvMax(Number(e.target.value))} />
          </label>
        </div>
      )}
      {exists && <div className="exp-newmod-err">Tag already exists</div>}
      {tag.length > 0 && nameError && <div className="exp-newmod-err">{nameError}</div>}
      {!areaExists && <div className="exp-newmod-err">Select an existing plant area.</div>}
      <div className="exp-newmod-actions">
        <button className="tbtn sm" disabled={!valid} onClick={submit}>
          Create
        </button>
        <button className="tbtn sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  )
}

function NewEquipmentModuleForm({
  onDone,
  initialArea
}: {
  onDone: () => void
  initialArea: string
}): JSX.Element {
  const createEquipmentModule = useStore((s) => s.createEquipmentModule)
  const areas = useStore((s) => s.areas)
  const equipment = useStore((s) => s.equipment)
  const [tag, setTag] = useState('')
  const [description, setDescription] = useState('')
  const [area, setArea] = useState(initialArea)

  const normTag = tag.trim().toUpperCase()
  const exists = normTag.length > 0 && !!equipment[normTag]
  const areaExists = areas.includes(area)
  const valid = normTag.length > 0 && !exists && areaExists

  return (
    <div className="exp-newmod">
      <div className="exp-newmod-title">Create Equipment Module</div>
      <label>
        Tag
        <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. EM-FEED-DOSING" />
      </label>
      <label>
        Description
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" />
      </label>
      <label>
        Area
        <select value={area} onChange={(e) => setArea(e.target.value)}>
          {!areaExists && <option value={area}>{area} (no longer exists)</option>}
          {areas.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      {exists && <div className="exp-newmod-err">Tag already exists</div>}
      {!areaExists && <div className="exp-newmod-err">Select an existing plant area.</div>}
      <div className="exp-newmod-actions">
        <button
          className="tbtn sm"
          disabled={!valid}
          onClick={() => {
            createEquipmentModule(normTag, description.trim() || normTag, area)
            if (!useStore.getState().equipment[normTag]) return
            onDone()
          }}
        >
          Create
        </button>
        <button className="tbtn sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  )
}

function engineeringEntries(batch: boolean, aum: boolean): { name: string; type: string; selection: EngineeringSelection }[] {
  const items: { name: string; type: string; selection: EngineeringSelection }[] = []
  const add = (values: object, type: string, select: (name: string) => EngineeringSelection): void => {
    for (const name of Object.keys(values)) items.push({ name, type, selection: select(name) })
  }
  add(useLibrary.getState().classes, 'Control Module Class', name => ({ t: 'cmClass', name }))
  if (aum) {
    const b = useBatch.getState()
    add(b.phaseClasses, 'Phase Class', name => ({ t: 'class', cls: 'phase', name }))
    add(b.pcellClasses, 'Process Cell Class', name => ({ t: 'class', cls: 'pcell', name }))
    add(b.unitClasses, 'Unit Class', name => ({ t: 'class', cls: 'unit', name }))
    add(b.processCells, 'Batch Process Cell', name => ({ t: 'cell', name }))
    add(b.units, 'Unit Module', name => ({ t: 'unit', name }))
    add(useEm.getState().classes, 'Equipment Module Class', name => ({ t: 'emClass', name }))
    add(useEm.getState().instances, 'Equipment Module', tag => ({ t: 'emInstance', tag }))
  }
  if (batch) add(useExecutive.getState().recipes, 'Executive Recipe', name => ({ t: 'recipe', name }))
  return items
}
