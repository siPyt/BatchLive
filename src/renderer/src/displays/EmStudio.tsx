import { useDraftHistory } from '../ui/useDraftHistory'
import { useEffect, useState } from 'react'
import { useUi } from '../ui/uiStore'
import { useStore } from '../engine/store'
import type { AnyModule } from '../engine/types'
import { useLibrary } from '../engine/libraryStore'
import { insertSequence, deleteStep, QUALIFIER_LABEL, type PhaseSfc } from '../engine/batchConfig'
import {
  DEVICE_PARAMS, EM_PARAMS, IDLE, emCheckEnv, emDisplay, emDownloadState, emParamType, itemChoices, itemError, namedSetOf, stateName, stateParamsOf, useEm,
  type EmClass, type EmItem
} from '../engine/emStore'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { ContextMenu } from '../components/LibraryExplorer'
import { BatchIcon } from '../components/BatchExplorer'
import { ModuleIcon } from '../components/EngineeringIcons'
import { BatchStudio, useBatchView } from './BatchStudio'
import { BatchParameters, type BatchRow } from './BatchParameters'
import { RBtn as Btn, RGroup as Group, RStack as Stack } from './BatchRibbon'
import { ActionDialog, SfcPalette, SequenceDialog, SfcDiagram, StepDialog, TransitionDialog, type ExprCtx } from './PhaseStudio'
import { confirmCloseStudio } from '../components/StudioSaveReminder'

// equipment module instance: command-driven COMMAND_0000n sequences or the
// state-driven Items / State Parameters grids, the A_COMMAND / A_PV parameters and the module blocks.
// The State Parameters grid, the parameter pane following the selected block, the Items grid columns
// and the alarm pane follow screenshots of a current DeltaV system (state-driven EM class).

type Menu = { x: number; y: number; label: string; items: { label: string; onClick?: () => void; danger?: boolean; disabled?: string; separator?: boolean }[] }
type Sel = { k: 'step' | 'transition'; i: number } | null
type ParamRow = { name: string; value: string; type: string }
const DRAG_SFC = 'application/x-bl-em-sfc'
const ALARM_COLUMNS = ['Alarm', 'Word', 'State', 'Parameter', 'Limit value', 'Enable', 'Inverted', 'Priority', '%P1 parameter', '%P2 parameter', 'Functional Classification', 'Alarm Help', 'Alarm Description']
const isModePath = (path: string): boolean => /\/MODE\./.test(path)
/** Items grid value text: "= CLOSE", and "= Cascade/" for mode items. */
const itemValueText = (it: EmItem, v: string): string => (v ? `= ${v}${isModePath(it.write) ? '/' : ''}` : '')

/** Status bar word for a module block's instance: two stage valves report CLOSED / DRIBBLE / BULK. */
function childState(m: AnyModule | undefined, className: string): string {
  if (m?.type === 'VALVE') return m.dcState.startsWith('GOING') ? 'TRAVEL' : !m.open ? 'CLOSED' : m.twoStage ? (m.bulk ? 'BULK' : 'DRIBBLE') : 'OPEN'
  if (m?.type === 'MOTOR') return m.running ? 'RUNNING' : 'STOPPED'
  return className
}

export function emExprCtx(cls: EmClass): ExprCtx {
  return {
    check: emCheckEnv(cls),
    internal: [
      ...Object.values(cls.children).flatMap(ch => DEVICE_PARAMS.slice(0, 6).map(p => ({ key: `${ch.name}/${p}`, text: `${ch.name}/${p}`, note: `Module block (${ch.className})`, insert: `'^/${ch.name}/${p}'` }))),
      ...EM_PARAMS.map(([n]) => ({ key: n, text: n, note: 'Equipment module parameter', insert: `'^/${n}.CV'` }))
    ],
    internalNote: `Module blocks and parameters of ${cls.name}. ^/ refers one level up, from the command block to the equipment module.`,
    aliases: null,
    aliasNote: 'Equipment module classes have no unit aliases; use Insert Internal Parameter for their module blocks'
  }
}

export function EmStudio(): JSX.Element {
  const target = useUi(s => s.studioEm)
  const className = target?.className ?? ''
  const instance = target?.instance ?? null
  const block = target?.block ?? null
  const saved = useEm(s => s.classes[className])
  const draft = useEm(s => s.drafts[className])
  const inst = useEm(s => (instance ? s.instances[instance] : undefined))
  const dep = useEm(s => (instance ? s.deployed[instance] : undefined))
  const rt = useEm(s => (instance ? s.runtime[instance] : undefined))
  const assigned = useLibrary(s => (instance ? s.assignments[instance] : undefined))
  const modules = useStore(s => s.modules)
  const historyActions = useDraftHistory(saved, draft, value => {
    if (!value) useEm.getState().discardDraft(className)
    else useEm.setState(s => ({ drafts: { ...s.drafts, [className]: value } }))
  }, !instance)
  const studio = useBatchView()
  const { zoom } = studio
  const [view, setView] = useState<'Items' | 'State Parameters'>('Items')
  const [sel, setSel] = useState<Sel>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [seqAfter, setSeqAfter] = useState<number | null>(null)
  const [stepDlg, setStepDlg] = useState<number | null>(null)
  const [trDlg, setTrDlg] = useState<number | null>(null)
  const [actionDlg, setActionDlg] = useState<{ step: number; index: number | null } | null>(null)
  const [itemDlg, setItemDlg] = useState<{ index: number | null } | null>(null)
  const [commandDlg, setCommandDlg] = useState<string | null>(null)
  const [paramSel, setParamSel] = useState<string | null>(null)
  const [contentSel, setContentSel] = useState<string | null>(null)
  const [itemSel, setItemSel] = useState<number | null>(null)
  const [valueDlg, setValueDlg] = useState<{ item: number; state: number } | null>(null)
  const [orderDlg, setOrderDlg] = useState<number | null>(null)
  const [rootOpen, setRootOpen] = useState(true)
  const [monitorOpened, setMonitorOpened] = useState(false)
  useEffect(() => {
    setSel(null)
    setContentSel(null)
    setParamSel(null)
  }, [block])

  const online = !!instance
  // On-line shows the downloaded configuration; Edit shows the class (with unsaved changes).
  const cls: EmClass | undefined = online ? dep?.cls ?? saved : draft ?? saved
  if (!cls) return <div className="display studio class-studio"><div className="exp-empty">Equipment module class {className} does not exist.
    <button className="tbtn sm" onClick={() => { useUi.getState().closeEmStudio(); useUi.getState().navigate('explorer') }}>Close</button></div></div>

  const dirty = !online && !!draft
  const cmd = block ? cls.commands[Object.keys(cls.commands).find(k => cls.commands[k].block === block) ?? ''] : undefined
  const sfc: PhaseSfc | undefined = cmd?.sfc
  const ctx = emExprCtx(cls)
  const commandDriven = cls.algorithm === 'Command driven'
  const childTag = (b: string): string | undefined => (online ? (dep?.children ?? inst?.children)?.[b] : undefined)
  const edit = (fn: (d: EmClass) => string | null | void): boolean => {
    if (online) { window.alert('On-line view: open the class to change its configuration'); return false }
    const r = useEm.getState().editDraft(className, fn)
    if (!r.ok) window.alert(r.error)
    return r.ok
  }
  const editSfc = (fn: (s: PhaseSfc) => PhaseSfc | string): boolean => cmd ? edit(d => {
    const key = String(cmd.value)
    const r = fn(d.commands[key].sfc)
    if (typeof r === 'string') return r
    d.commands[key].sfc = r
  }) : false
  const save = (): void => { if (!useEm.getState().drafts[className]) return; const r = useEm.getState().saveClass(className); if (!r.ok) window.alert(r.error) }
  const close = (): void => {
    const leave = (): void => { useUi.getState().closeEmStudio(); useUi.getState().navigate('explorer') }
    if (online || !useEm.getState().drafts[className]) { leave(); return }
    void confirmCloseStudio().then(ok => { if (ok) leave() })
  }
  const drill = (b: string | null): void => { setContentSel(null); useUi.getState().openEmStudio(className, instance, b) }
  const afterIndex = (): number => (sel ? sel.i : sfc ? sfc.steps.length - 1 : 0)
  const addPair = (after: number): void => { if (sfc && editSfc(s => insertSequence(s, after, 1))) setSel({ k: 'step', i: Math.min(after + 1, sfc.steps.length) }) }
  const paletteAction = (item: string, after: number): void => {
    if (item === 'Sequence') setSeqAfter(after)
    else if (item === 'Step' || item === 'Transition') addPair(after)
    else window.alert('Every command sequence terminates after its last transition; the termination is already drawn.')
  }
  const status = (b: string): string => rt?.blocks[b] ?? 'Idle'
  const setStateParam = (value: number, patch: Partial<{ enabled: boolean; cfmMaxTime: number; cfmMinTime: number }>): boolean =>
    edit(d => { d.stateParams = { ...(d.stateParams ?? {}), [String(value)]: { ...stateParamsOf(d, value), ...patch } } })
  const moveItem = (dir: -1 | 1): void => {
    if (itemSel === null) return
    const j = itemSel + dir
    if (j < 0 || j >= cls.items.length) return
    const from = itemSel
    if (edit(d => { const [x] = d.items.splice(from, 1); d.items.splice(j, 0, x) })) setItemSel(j)
  }
  /** Items right-click menu: Add, Modify Value, Set Operator, Delete, Rename, Set Order, What's This. */
  const itemMenu = (e: React.MouseEvent, i: number | null, stateValue: number | null): void => {
    e.preventDefault(); e.stopPropagation()
    if (online) return
    if (i !== null) setItemSel(i)
    const it = i === null ? undefined : cls.items[i]
    const none = 'Right-click an item first'
    setMenu({ x: e.clientX, y: e.clientY, label: it?.name ?? 'Items', items: [
      { label: 'Add...', onClick: () => setItemDlg({ index: null }) },
      { label: 'Modify Value...', onClick: it && stateCols.length ? () => setValueDlg({ item: i!, state: stateValue ?? stateCols[0].value }) : undefined, disabled: it ? (stateCols.length ? undefined : 'The named set has no states') : none },
      { label: 'Set Operator...', disabled: it ? 'Only the = operator is simulated' : none },
      { label: 'Delete', danger: true, disabled: it ? undefined : none, onClick: it ? () => { if (edit(d => { d.items.splice(i!, 1); for (const row of Object.values(d.states)) delete row[it.name] })) setItemSel(null) } : undefined },
      { label: 'Rename...', onClick: it ? () => setItemDlg({ index: i }) : undefined, disabled: it ? undefined : none },
      { label: 'Set Order...', onClick: it ? () => setOrderDlg(i) : undefined, disabled: it ? undefined : none },
      { label: "What's This?", onClick: () => window.alert('Items: each item writes its Written to Path parameter to the value in the column of the requested state and confirms it through the Readback Path. Right-click a state cell and select Modify Value to change it.') }
    ] })
  }
  /** On-line parameter list right-click: Force Input..., Remove Forced Input, Set Value... */
  const paramMenu = (e: React.MouseEvent, name: string): void => {
    e.preventDefault(); e.stopPropagation()
    setParamSel(name)
    const writable = WRITABLE_PARAMS.includes(name)
    setMenu({ x: e.clientX, y: e.clientY, label: name, items: [
      { label: 'Force Input...', disabled: 'Forcing is not simulated for equipment module parameters' },
      { label: 'Remove Forced Input', disabled: 'Nothing is forced' },
      { label: 'Set Value...', onClick: writable && dep ? () => setCommandDlg(name) : undefined,
        disabled: !dep ? 'Download the equipment module first' : writable ? undefined : `${name} is a read-only parameter` }
    ] })
  }
  const liveStep = online && rt?.running && cmd && rt.running.value === cmd.value && rt.running.seq ? cmd.sfc.steps[rt.running.seq.step]?.name ?? null : null
  const title = online ? `${inst?.area ?? ''}/${inst?.unit ?? ''}/${instance}` : `Advanced Definitions/Equipment Module Classes/${cls.category}/${className}`
  const dl = online ? emDownloadState(instance!, assigned) : null
  const selStep = sel?.k === 'step' && sfc ? sfc.steps[sel.i] : undefined
  const set = namedSetOf(cls.namedSet)
  const stateCols = (set?.entries ?? []).filter(e => e.value !== IDLE)
  // Contents of the EM in the hierarchy's right pane, alphabetical as in DeltaV.
  type Content = { name: string; kind: 'module'; className: string } | { name: string; kind: 'command' | 'generated' }
  const contents: Content[] = [
    ...Object.values(cls.children).map(ch => ({ name: ch.name, kind: 'module' as const, className: ch.className })),
    ...(commandDriven
      ? Object.values(cls.commands).map(c => ({ name: c.block, kind: 'command' as const }))
      : [...['DRIVE', 'READBACK', 'TARGET', 'TARGET_REACHED'], ...stateCols.map(s => `STATE_${String(s.value).padStart(5, '0')}`)].map(name => ({ name, kind: 'generated' as const }))),
    { name: 'MONITOR', kind: 'generated' as const }
  ].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  // Parameter pane follows the selected block (DeltaV): the EM's own parameters, a STATE_0000n block's
  // state parameters plus one value per item, or READBACK's item readback references.
  const picked = !block && contentSel && contents.some(c => c.name === contentSel) ? contentSel : null
  const stateOf = (name: string): number | null => (/^STATE_\d{5}$/.test(name) ? Number(name.slice(6)) : null)
  const selectedCommand = Object.values(cls.commands).find(c => c.block === picked)?.block ??
    Object.values(cls.commands)[0]?.block ?? null
  const paramRows: ParamRow[] | null = (() => {
    const command = Object.values(cls.commands).find(c => c.block === picked)
    if (command) return [
      { name: 'ENABLED', value: command.enabled ? 'True' : 'False', type: 'Boolean' },
      { name: 'MAX_TIME', value: String(command.maxTime), type: 'Floating point' },
      { name: 'STATE', value: command.state, type: 'Named Set' },
      ...(online ? [{ name: 'STATUS', value: status(command.block), type: 'String' }] : [])
    ]
    if (!picked) return EM_PARAMS.filter(([key]) => cls.algorithm === 'State driven'
      ? !['A_CMD_CHANGED', 'A_RESTART', 'A_RESTART_REQ'].includes(key)
      : !['A_CUR_SEQ_NO', 'A_RESTART_SEQ'].includes(key)).map(([n, d]) => ({ name: n, value: online ? emDisplay(dep, rt, n) : d, type: emParamType(n, d) }))
    const sv = commandDriven ? null : stateOf(picked)
    if (sv !== null) {
      const sp = stateParamsOf(cls, sv)
      return [
        { name: 'CFM_MAX_TIME', value: String(sp.cfmMaxTime), type: 'Floating point' },
        { name: 'CFM_MIN_TIME', value: String(sp.cfmMinTime), type: 'Floating point' },
        { name: 'ENABLED', value: sp.enabled ? 'True' : 'False', type: 'Boolean' },
        ...cls.items.map(it => ({ name: it.name, value: cls.states[String(sv)]?.[it.name] ?? '', type: isModePath(it.write) ? '' : 'Named Set' }))
      ].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    }
    if (!commandDriven && picked === 'READBACK') return cls.items.map(it => ({ name: it.name, value: `'^/${it.readback.replace(/\.CV$/, '')}'`, type: 'Internal Reference' }))
    return null
  })()

  const parameters: BatchRow[] = (paramRows ?? []).map(r => ({
    ...r, category: picked ?? (r.name.startsWith('A_') ? 'Operating' : 'General'),
    user: !picked && (r.name === 'A_COMMAND' || r.name === 'A_PV'),
    quick: WRITABLE_PARAMS.includes(r.name),
    menu: !picked && online ? e => paramMenu(e, r.name) : undefined,
    open: !picked && online && dep && WRITABLE_PARAMS.includes(r.name)
      ? () => setCommandDlg(r.name) : undefined
  }))
  const selectedTransition = sel?.k === 'transition' ? sfc?.transitions[sel.i] : null
  const editClass = (): void => useUi.getState().openEmStudio(className, null, block)
  return <BatchStudio {...historyActions} view={studio} className="class-studio em-studio"
    data={{ 'data-em-studio': className, 'data-em-instance': instance ?? '',
      'data-command-block': block ?? '' }}
    title={`[${title}${block ? '/' + block : ''}${online ? ' [On-Line Mode]' : ''}] - Control Studio${dirty ? ' *' : ''}`}
    detail={online ? `${dl === 'current' ? 'Downloaded' : dl === 'pending' ? 'Download pending' : dl === 'not-downloaded' ? 'Not downloaded' : 'Not assigned'} · A_PV ${emDisplay(dep, rt, 'A_PV')}` :
      `${cls.algorithm} · named set ${cls.namedSet} · revision ${cls.revision}${dirty ? ' · unsaved changes' : ''}`}
    onSave={dirty ? save : undefined} onClose={close}
    onDiscard={() => { useEm.getState().discardDraft(className); setSel(null); setItemSel(null) }}
    online={online && <Group label="Diagram Mode">
      <Btn glyph="edit" label="Edit" onClick={editClass} />
      <Btn glyph="backOut" label="Back Out" onClick={() => drill(null)}
        off={block ? undefined : 'Already at the equipment module level'} />
    </Group>}
    home={<>
      <Group label="Insert">
        {commandDriven ? <>
          <Btn glyph="new" label="Sequence" onClick={sfc && !online ? () => setSeqAfter(afterIndex()) : undefined} off={online ? 'On-line view' : sfc ? undefined : 'Drill down into a command block first'} />
          <Stack>
            <Btn glyph="stateItem" label="Step" small onClick={sfc && !online ? () => addPair(afterIndex()) : undefined} off={online ? 'On-line view' : sfc ? undefined : 'Drill down into a command block first'} />
            <Btn glyph="logic" label="Action" small onClick={selStep && !online ? () => setActionDlg({ step: sel!.i, index: null }) : undefined} off={selStep && !online ? undefined : 'Select a step first'} />
          </Stack>
        </> : <Btn glyph="new" label="State Item" onClick={!online ? () => setItemDlg({ index: null }) : undefined} off={online ? 'On-line view' : undefined} />}
      </Group>
      <Group label="Algorithm">
        <Btn glyph="drillDown" label="Drill Down" onClick={commandDriven && !block ? () => drill(selectedCommand) : undefined} off={commandDriven && !block ? undefined : 'Select a command block in the hierarchy'} />
        <Btn glyph="backOut" label="Back Out" onClick={block ? () => drill(null) : undefined} off={block ? undefined : 'Already at the equipment module level'} />
      </Group>
      <Group label="Diagram Mode">
        <Btn glyph="onlineDebug" label="On-Line" active={online} off={online ? undefined : 'Open an equipment module instance (Explorer ▸ unit module ▸ equipment module ▸ Open with Control Studio) to go on-line'} />
        <Btn glyph="edit" label="Edit" active={!online} onClick={online ? editClass : undefined} />
      </Group>
      <Group label="Class">
        <Btn glyph="namedSet" label="Named Set" off={`Named set ${cls.namedSet}; change it in Explorer ▸ class ▸ Properties`} />
      </Group>
    </>}
    tree={
      <div className="batch-tree" role="tree" aria-label="Equipment module hierarchy">
        <div className={'cs7-node' + (!block && !picked ? ' on' : '')} role="treeitem" aria-selected={!block} aria-expanded={rootOpen} onClick={() => drill(null)}>
          <span className="tv-box" aria-label={rootOpen ? 'Collapse' : 'Expand'} onClick={e => { e.stopPropagation(); setRootOpen(o => !o) }}>{rootOpen ? '−' : '+'}</span>
          <ModuleIcon kind="equipment" /> {instance ?? className}
        </div>
        {rootOpen && <>
          {commandDriven && Object.values(cls.commands).map(c => <button key={c.block} type="button" role="treeitem" aria-selected={c.block === block} data-command-node={c.block}
            className={'cs7-node' + (c.block === block ? ' on' : '') + (online && status(c.block) === 'Running' ? ' ps-live' : '')}
            title={c.block} onClick={() => drill(c.block)}><BatchIcon kind="composite" />{c.block}</button>)}
          {/* MONITOR is not simulated, so expanding it finds nothing and the box clears. */}
          <div className="cs7-node disabled" role="treeitem" data-monitor-node title="MONITOR is not executed by the simulator">
            {!monitorOpened && <span className="tv-box" aria-label="Expand MONITOR" onClick={() => setMonitorOpened(true)}>+</span>}
            <BatchIcon kind="composite" />MONITOR</div>
        </>}
      </div>
    }
    contents={
      <div className="batch-contents" role="list" aria-label={`Contents of ${block ?? instance ?? className}`}>
        {!block ? contents.map(it => it.kind === 'module'
          ? <button key={it.name} type="button" role="listitem" className={'cs7-node' + (picked === it.name ? ' on' : '')} data-module-block={it.name}
            title={`Module block (${it.className})`} onClick={() => setContentSel(it.name)}>
            <ModuleIcon kind="control" />{childTag(it.name) ? `${childTag(it.name)} (${it.name})` : it.name}</button>
          : it.kind === 'command'
            ? <button key={it.name} type="button" role="listitem" data-content-node={it.name}
              className={'cs7-node' + (picked === it.name ? ' on' : '') + (online && status(it.name) === 'Running' ? ' ps-live' : '')}
              title={`${it.name} — double-click to drill down`} onClick={() => setContentSel(it.name)} onDoubleClick={() => drill(it.name)}><BatchIcon kind="composite" />{it.name}</button>
            : <button key={it.name} type="button" role="listitem" className={'cs7-node' + (picked === it.name ? ' on' : '')} data-content-node={it.name}
              title={`${it.name} is generated by DeltaV for the ${cls.algorithm.toLowerCase()} algorithm`} onClick={() => setContentSel(it.name)}><BatchIcon kind="composite" />{it.name}</button>)
        : sfc?.steps.map((s, i) => <div key={s.id}>
          <button type="button" role="listitem" className={'cs7-node' + (sel?.k === 'step' && sel.i === i ? ' on' : '') + (liveStep === s.name ? ' ps-live' : '')}
            onClick={() => setSel({ k: 'step', i })} onDoubleClick={() => setStepDlg(i)}><span className="ps-ico-step" />{s.name}</button>
          {sfc.transitions[i] && <button type="button" role="listitem" className={'cs7-node' + (sel?.k === 'transition' && sel.i === i ? ' on' : '')}
            onClick={() => setSel({ k: 'transition', i })} onDoubleClick={() => setTrDlg(i)}><span className="ps-ico-tr" />{sfc.transitions[i].name}</button>}
        </div>)}
      </div>
    }
    parameters={<BatchParameters label={`${picked ?? 'Equipment module'} parameters`}
      rows={parameters} online={online && !picked} selected={paramSel} onSelect={setParamSel}
      empty={`No parameters available for ${picked}.`} />}
    diagram={
      <div className="cs7-diagram ps-canvas" onMouseDown={() => setSel(null)}
        onDragOver={e => { if (sfc && !online && e.dataTransfer.types.includes(DRAG_SFC)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
        onDrop={e => { const item = e.dataTransfer.getData(DRAG_SFC); if (item && sfc && !online) { e.preventDefault(); paletteAction(item, afterIndex()) } }}>
        {sfc ? <SfcDiagram sfc={sfc} zoom={zoom} sel={sel} liveStep={liveStep} stepTime={rt?.running?.seq?.stepTime} onSelect={setSel} onStepOpen={i => setStepDlg(i)} onTrOpen={i => setTrDlg(i)}
          onStepMenu={(i, e) => { e.preventDefault(); setSel({ k: 'step', i }); if (!online) setMenu({ x: e.clientX, y: e.clientY, label: sfc.steps[i].name, items: [
            { label: 'Properties...', onClick: () => setStepDlg(i) }, { label: 'Add Action...', onClick: () => setActionDlg({ step: i, index: null }) },
            { label: 'Add Sequence After...', onClick: () => setSeqAfter(i) },
            { label: 'Delete', danger: true, onClick: () => { if (editSfc(s => deleteStep(s, i))) setSel(null) }, disabled: sfc.steps.length <= 1 ? 'A sequence needs at least its initial step' : undefined }] }) }}
          onTrMenu={(i, e) => { e.preventDefault(); setSel({ k: 'transition', i }); if (!online) setMenu({ x: e.clientX, y: e.clientY, label: sfc.transitions[i].name, items: [{ label: 'Properties...', onClick: () => setTrDlg(i) }] }) }} /> :
          commandDriven ? <table style={{ zoom }} className="studio-param-table em-cmd-table" aria-label="Command function blocks">
            <thead><tr><th>Command Function Block</th><th>State Name</th><th>Maximum Time</th><th>Enabled</th>{online && <th>Status</th>}</tr></thead>
            <tbody>{Object.values(cls.commands).map(c => <tr key={c.block} data-command={c.block} aria-selected={picked === c.block}
              onClick={() => setContentSel(c.block)} onDoubleClick={() => drill(c.block)}
              className={online && status(c.block) === 'Running' ? 'em-running' : undefined}>
              <td>{c.block}</td><td>{c.state}</td>
              <td>{online ? c.maxTime : <input aria-label={`${c.block} maximum time`} type="number" min={0} value={c.maxTime} className="em-cell-input"
                onChange={e => edit(d => { d.commands[String(c.value)].maxTime = Math.max(0, Number(e.target.value) || 0) })} />}</td>
              <td>{online ? (c.enabled ? 'True' : 'False') : <select aria-label={`${c.block} enabled`} value={c.enabled ? 'True' : 'False'}
                onChange={e => edit(d => { d.commands[String(c.value)].enabled = e.target.value === 'True' })}><option>True</option><option>False</option></select>}</td>
              {online && <td data-status={status(c.block)}>{status(c.block)}</td>}
            </tr>)}</tbody>
          </table> : <div style={{ zoom }} className="em-state-driven">
            <div className="em-tabbar">
              <div className="dvd-tabs" role="tablist">{(['Items', 'State Parameters'] as const).map(t => <button key={t} role="tab" aria-selected={t === view} className={t === view ? 'on' : ''} onClick={() => setView(t)}>{t}</button>)}</div>
              {view === 'Items' && <span className="em-order-arrows">
                <button type="button" className="tbtn sm" aria-label="Move item up" title="Move the selected item up" disabled={online || itemSel === null || itemSel === 0} onClick={() => moveItem(-1)}>↑</button>
                <button type="button" className="tbtn sm" aria-label="Move item down" title="Move the selected item down" disabled={online || itemSel === null || itemSel >= cls.items.length - 1} onClick={() => moveItem(1)}>↓</button>
              </span>}
            </div>
            {view === 'Items' ? <div className="em-items-area" data-items-area onContextMenu={e => itemMenu(e, null, null)}>
            <table className="studio-param-table em-items" aria-label="Items">
              <thead><tr><th>Item</th><th>Sequence</th><th>Written to Path</th><th>Readback Path</th>{stateCols.map(s => <th key={s.value}>{s.name} ({s.value})</th>)}</tr></thead>
              <tbody>{cls.items.map((it, i) => <tr key={it.name} data-item={it.name} className={itemSel === i ? 'em-item-sel' : undefined}
                onClick={() => setItemSel(i)} onContextMenu={e => itemMenu(e, i, null)} onDoubleClick={() => !online && setItemDlg({ index: i })}>
                <td>{it.name}</td><td>{it.sequence ?? 0}</td><td>{it.write}</td><td>{it.readback}</td>
                {stateCols.map(s => { const v = cls.states[String(s.value)]?.[it.name] ?? ''; return <td key={s.value} aria-label={`${it.name} ${s.name}`} data-value={v}
                  onContextMenu={e => itemMenu(e, i, s.value)} onDoubleClick={e => { e.stopPropagation(); if (!online) { setItemSel(i); setValueDlg({ item: i, state: s.value }) } }}>{itemValueText(it, v)}</td> })}
              </tr>)}
              {!cls.items.length && <tr><td colSpan={4 + stateCols.length}>Right-click in the Items area and select Add.</td></tr>}</tbody>
            </table></div> : <table className="studio-param-table em-state-params" aria-label="State Parameters">
              <thead><tr><th>Parameter</th>{stateCols.map(s => <th key={s.value}>{s.name} ({s.value})</th>)}</tr></thead>
              <tbody>
                <tr data-state-param="ENABLED"><td>ENABLED</td>{stateCols.map(s => { const sp = stateParamsOf(cls, s.value); return <td key={s.value}>{online ? (sp.enabled ? 'True' : 'False') :
                  <select aria-label={`ENABLED ${s.name}`} value={sp.enabled ? 'True' : 'False'} onChange={e => setStateParam(s.value, { enabled: e.target.value === 'True' })}><option>True</option><option>False</option></select>}</td> })}</tr>
                {([['CFM_MAX_TIME', 'cfmMaxTime'], ['CFM_MIN_TIME', 'cfmMinTime']] as const).map(([label, key]) => <tr key={label} data-state-param={label}><td>{label}</td>
                  {stateCols.map(s => { const sp = stateParamsOf(cls, s.value); return <td key={s.value}>{online ? sp[key] :
                    <input aria-label={`${label} ${s.name}`} type="number" min={0} value={sp[key]} className="em-cell-input"
                      onChange={e => setStateParam(s.value, { [key]: Math.max(0, Number(e.target.value) || 0) })} />}</td> })}</tr>)}
              </tbody>
            </table>}
          </div>}
      </div>
    }
    palette={sfc && <SfcPalette disabled={online} dragType={DRAG_SFC}
      onInsert={x => paletteAction(x, afterIndex())} />}
    selection={selStep?.name ?? selectedTransition?.name}
    actions={!!sfc}
    lower={!sfc ? <table aria-label="Alarms">
      <thead><tr>{ALARM_COLUMNS.map(c => <th key={c}>{c}</th>)}</tr></thead><tbody />
    </table> : selectedTransition ? <table aria-label="Transition">
      <thead><tr><th>Transition</th><th>Expression</th><th>Description</th></tr></thead>
      <tbody><tr onDoubleClick={() => setTrDlg(sel!.i)}>
        <td>{selectedTransition.name}</td><td className="ps-code">{selectedTransition.condition}</td>
        <td>{selectedTransition.description}</td>
      </tr></tbody>
    </table> : <table aria-label="Actions">
      <thead><tr><th>Action</th><th>Text</th><th>Description</th><th>Type</th>
        <th>Qualifier</th><th>Time</th></tr></thead>
      <tbody>{selStep ? selStep.actions.map((a, ai) =>
        <tr key={a.name} data-action={a.name}
          onDoubleClick={() => !online && setActionDlg({ step: sel!.i, index: ai })}>
          <td>{a.name}</td><td className="ps-code">{a.expression}</td>
          <td>{a.description}</td><td>{a.type}</td><td>{QUALIFIER_LABEL[a.qualifier]}</td>
          <td>{a.qualifier === 'D' || a.qualifier === 'L' ? a.time + ' s' : ''}</td>
        </tr>) : <tr><td colSpan={6}>Select a step to see its actions.</td></tr>}</tbody>
    </table>}
    status={<>
      <span>{online ? `Assigned to: ${assigned ?? '<unassigned>'} · A_COMMAND ${emDisplay(dep, rt, 'A_COMMAND')} · A_TARGET ${emDisplay(dep, rt, 'A_TARGET')} · A_PV ${emDisplay(dep, rt, 'A_PV')}${rt?.error ? ` · ${rt.error}` : ''}` : 'Assigned to: <unassigned>'}</span>
      <span>{Object.values(cls.children).map(ch => `${ch.name}: ${childState(childTag(ch.name) ? modules[childTag(ch.name)!] : undefined, ch.className)}`).join(' · ')}</span>
    </>}>
    {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    {seqAfter !== null && sfc && <SequenceDialog itemCount={sfc.steps.length + sfc.transitions.length} onClose={() => setSeqAfter(null)}
      onOk={count => { if (editSfc(s => insertSequence(s, seqAfter, count))) setSeqAfter(null) }} />}
    {stepDlg !== null && sfc?.steps[stepDlg] && <StepDialog key={sfc.steps[stepDlg].id} sfc={sfc} index={stepDlg} composite={block!} ctx={ctx}
      onClose={() => setStepDlg(null)} onOk={next => { if (online || editSfc(s => ({ ...s, steps: s.steps.map((st, i) => (i === stepDlg ? next : st)) }))) setStepDlg(null) }} />}
    {trDlg !== null && sfc?.transitions[trDlg] && <TransitionDialog key={sfc.transitions[trDlg].id} sfc={sfc} index={trDlg} composite={block!} ctx={ctx}
      onClose={() => setTrDlg(null)} onOk={next => { if (online || editSfc(s => ({ ...s, transitions: s.transitions.map((t, i) => (i === trDlg ? next : t)) }))) setTrDlg(null) }} />}
    {actionDlg && sfc?.steps[actionDlg.step] && <ActionDialog step={sfc.steps[actionDlg.step].name} composite={block!} ctx={ctx}
      action={actionDlg.index === null ? null : sfc.steps[actionDlg.step].actions[actionDlg.index]} existing={sfc.steps[actionDlg.step].actions.map(a => a.name)}
      onClose={() => setActionDlg(null)} onOk={a => {
        const { step, index } = actionDlg
        if (editSfc(s => ({ ...s, steps: s.steps.map((st, i) => (i !== step ? st : { ...st, actions: index === null ? [...st.actions, a] : st.actions.map((x, j) => (j === index ? a : x)) })) }))) setActionDlg(null)
      }} />}
    {itemDlg && <ItemDialog cls={cls} index={itemDlg.index} onClose={() => setItemDlg(null)} onOk={item => {
      const i = itemDlg.index
      if (edit(d => {
        const others = d.items.filter((_, j) => j !== i)
        const err = itemError(d, item, others)
        if (err) return err
        if (i === null) d.items.push(item)
        else {
          const old = d.items[i].name
          d.items[i] = item
          if (old !== item.name) for (const row of Object.values(d.states)) { row[item.name] = row[old]; delete row[old] }
        }
      })) setItemDlg(null)
    }} />}
    {commandDlg && instance && dep && <ParamPropertiesDialog tag={instance} param={commandDlg} namedSet={dep.cls.namedSet} current={rt?.command ?? IDLE} abortOnNew={!!rt?.abortOnNew} onClose={() => setCommandDlg(null)} />}
    {valueDlg && cls.items[valueDlg.item] && <ModifyValueDialog cls={cls} item={cls.items[valueDlg.item]} state={valueDlg.state} onClose={() => setValueDlg(null)}
      onOk={(state, value) => { const name = cls.items[valueDlg.item].name; if (edit(d => { d.states[String(state)] = { ...(d.states[String(state)] ?? {}), [name]: value } })) setValueDlg(null) }} />}
    {orderDlg !== null && cls.items[orderDlg] && <SetOrderDialog item={cls.items[orderDlg]} onClose={() => setOrderDlg(null)}
      onOk={n => { const i = orderDlg; if (edit(d => { d.items[i] = { ...d.items[i], sequence: n } })) setOrderDlg(null) }} />}
  </BatchStudio>
}

function ItemDialog({ cls, index, onOk, onClose }: { cls: EmClass; index: number | null; onOk: (item: EmItem) => void; onClose: () => void }): JSX.Element {
  const cur = index === null ? undefined : cls.items[index]
  const [v, setV] = useState<EmItem>(cur ?? { name: '', write: '', readback: '' })
  const [error, setError] = useState<string | null>(null)
  const paths = Object.values(cls.children).flatMap(ch => DEVICE_PARAMS.slice(0, 6).map(p => `${ch.name}/${p}`))
  const submit = (): void => {
    const item: EmItem = { name: v.name.trim().toUpperCase(), write: v.write.trim().toUpperCase(), readback: v.readback.trim().toUpperCase(), ...(cur?.sequence !== undefined ? { sequence: cur.sequence } : {}) }
    const err = itemError(cls, item, cls.items.filter((_, j) => j !== index))
    if (err) { setError(err); return }
    onOk(item)
  }
  return <SimulatorDialog className="module-download-dialog dvd dvd-wide" label={cur ? `Modify Item ${cur.name}` : 'Add Item'} onClose={onClose}>
    <datalist id="em-item-paths">{paths.map(p => <option key={p} value={p} />)}</datalist>
    <div className="lib-dlg-fields dvd-panel">
      <label>Item name:<input aria-label="Item name" autoFocus value={v.name} onChange={e => setV({ ...v, name: e.target.value.toUpperCase() })} /></label>
      <label>Write parameter path:<input aria-label="Write parameter path" list="em-item-paths" value={v.write} onChange={e => setV({ ...v, write: e.target.value })} /></label>
      <label>Readback parameter path:<input aria-label="Readback parameter path" list="em-item-paths" value={v.readback} onChange={e => setV({ ...v, readback: e.target.value })} /></label>
      <p className="exp-hint">Only module level parameters are available for the Write and Readback parameter paths (for example PRODUCT_VLV/MODE.TARGET and PRODUCT_VLV/MODE.ACTUAL).</p>
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={submit}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div>
    {error && <p role="alert" className="lib-dlg-error">{error}</p>}
  </SimulatorDialog>
}

/** Items ▸ Modify Value: the value an item is driven to for one named-set state. */
function ModifyValueDialog({ cls, item, state, onOk, onClose }: { cls: EmClass; item: EmItem; state: number; onOk: (state: number, value: string) => void; onClose: () => void }): JSX.Element {
  const stateCols = (namedSetOf(cls.namedSet)?.entries ?? []).filter(e => e.value !== IDLE)
  const [st, setSt] = useState(state)
  const [v, setV] = useState(cls.states[String(state)]?.[item.name] ?? '')
  const pick = (s: number): void => { setSt(s); setV(cls.states[String(s)]?.[item.name] ?? '') }
  return <SimulatorDialog className="module-download-dialog dvd" label={`Modify Value - ${item.name}`} onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      <label>State:<select aria-label="State" value={st} onChange={e => pick(Number(e.target.value))}>{stateCols.map(s => <option key={s.value} value={s.value}>{s.name} ({s.value})</option>)}</select></label>
      <label>Value:<select aria-label="Value" autoFocus value={v} onChange={e => setV(e.target.value)}>
        <option value="">(no change)</option>{itemChoices(cls, item).map(c => <option key={c} value={c}>= {c}</option>)}</select></label>
      <p className="exp-hint">Written to {item.write}, confirmed through {item.readback}.</p>
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={() => onOk(st, v)}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div>
  </SimulatorDialog>
}

/** Items ▸ Set Order: the item's Sequence number. */
function SetOrderDialog({ item, onOk, onClose }: { item: EmItem; onOk: (n: number) => void; onClose: () => void }): JSX.Element {
  const [n, setN] = useState(item.sequence ?? 0)
  return <SimulatorDialog className="module-download-dialog dvd" label={`Set Order - ${item.name}`} onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      <label>Sequence:<input aria-label="Sequence" type="number" min={0} step={1} autoFocus value={n} onChange={e => setN(Math.max(0, Math.floor(Number(e.target.value) || 0)))} /></label>
      <p className="exp-hint">Items with the same sequence run together. The next sequence starts after the group confirms.</p>
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={() => onOk(n)}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div>
  </SimulatorDialog>
}

const WRITABLE_PARAMS = ['A_COMMAND', 'A_ABT_ON_NEW_CMD', 'A_RESTART', 'A_RESTART_REQ', 'A_RESTART_SEQ']

/** "A_COMMAND Properties": Set Value... on an on-line equipment module parameter. */
export function ParamPropertiesDialog({ tag, param, namedSet, current, abortOnNew, onClose }: {
  tag: string; param: string; namedSet: string; current: number; abortOnNew: boolean; onClose: () => void
}): JSX.Element {
  const isCommand = param === 'A_COMMAND'
  const entries = namedSetOf(namedSet)?.entries ?? []
  const [v, setV] = useState(isCommand ? stateName(namedSet, current) : param === 'A_ABT_ON_NEW_CMD' && abortOnNew ? 'True' : 'False')
  const [error, setError] = useState<string | null>(null)
  const submit = (): void => {
    if (isCommand && v === stateName(namedSet, current)) { onClose(); return }
    if (param.startsWith('A_RESTART')) {
      if (v === 'False') { onClose(); return }
      const result = useEm.getState().restart(tag, param)
      if (result.ok) onClose()
      else setError(result.error)
      return
    }
    const r = isCommand ? useEm.getState().setCommand(tag, v) : useEm.getState().setAbortOnNew(tag, v === 'True')
    if (r.ok) onClose(); else setError(r.error)
  }
  return <SimulatorDialog className="module-download-dialog dvd" label={`${param} Properties`} onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      <label>Parameter name:<input aria-label="Parameter name" value={param} disabled readOnly /></label>
      <label>Parameter type:<select aria-label="Parameter type" value={isCommand ? 'Named Set' : 'Boolean'} disabled><option>{isCommand ? 'Named Set' : 'Boolean'}</option></select></label>
      <label>Parameter category:<select aria-label="Parameter category" value="Operating" disabled><option>Operating</option></select></label>
      <label className="lib-dlg-check"><input type="checkbox" disabled /> Restore parameter value after restart</label>
      <fieldset className="dvd-group">
        <legend>Properties</legend>
        {isCommand && <label>Named set:<span className="dvd-inline"><input aria-label="Named set" value={namedSet} disabled readOnly /><button type="button" className="tbtn sm" disabled>Browse...</button></span></label>}
        <label>{isCommand ? 'Named state:' : 'Value:'}<select aria-label={isCommand ? 'Named state' : 'Value'} autoFocus value={v} onChange={e => setV(e.target.value)}>
          {isCommand ? entries.map(e => <option key={e.value} value={e.name}>{e.name}</option>) : ['False', 'True'].map(b => <option key={b}>{b}</option>)}</select></label>
      </fieldset>
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={submit}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button>
      <button className="tbtn sm" disabled>Filter...</button></div>
    {error && <p role="alert" className="lib-dlg-error">{error}</p>}
  </SimulatorDialog>
}
