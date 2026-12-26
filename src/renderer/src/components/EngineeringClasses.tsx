import { useState } from 'react'
import { useLibrary } from '../engine/libraryStore'
import { useStore } from '../engine/store'
import { useBatchUi } from '../ui/batchUi'
import { useUi } from '../ui/uiStore'
import { askConfirm, askValue } from './AppNotices'
import { BatchClassTree, type BatchSel } from './BatchExplorer'
import { DeviceClassRows, EmClassTree } from './EmExplorer'
import { ModuleIcon } from './EngineeringIcons'
import { DvIcon, TreeRow } from './ExplorerControls'
import { alertResult, ContextMenu, useMenu } from './LibraryExplorer'

export const CLASS_DRAG = 'application/x-bl-class'
export type EngineeringSelection = BatchSel | { t: 'cmCategory'; name: string } | { t: 'cmClass'; name: string }
interface Props {
  depth: number
  sel: EngineeringSelection | null
  onSelect: (s: EngineeringSelection) => void
  units: boolean
}

export function EngineeringClasses({ depth, sel, onSelect, units }: Props): JSX.Element {
  const library = useLibrary()
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [menu, setMenu] = useMenu()
  const toggle = (key: string): void => setOpen(prev => ({ ...prev, [key]: !prev[key] }))
  const openStudio = useUi(s => s.openClassStudio)
  const batchSel = sel?.t === 'cmClass' || sel?.t === 'cmCategory' ? null : sel
  const newCategory = async (parent: string | null): Promise<void> => {
    const result = library.newCategory(parent)
    if (!alertResult(result)) return
    const name = await askValue('Category name', result.value)
    if (!name) { library.deleteCategory(result.value); return }
    const renamed = library.renameCategory(result.value, name)
    if (alertResult(renamed)) {
      onSelect({ t: 'cmCategory', name: renamed.value })
      setOpen(prev => ({ ...prev, [parent ?? 'cmRoot']: true }))
    }
  }
  const categories = (parent: string | null, level: number): JSX.Element[] =>
    Object.values(library.categories).filter(c => c.parent === parent).map(({ name }) => {
      const pick = (): void => onSelect({ t: 'cmCategory', name })
      const create = (): void => {
        const r = library.createClassFromTemplate('ANALOG', name)
        if (alertResult(r)) {
          setOpen(prev => ({ ...prev, [name]: true }))
          onSelect({ t: 'cmClass', name: r.value })
          openStudio(r.value)
        }
      }
      return <TreeRow key={name} depth={level} open={!!open[name]} onToggle={() => toggle(name)}
        icon={<DvIcon kind="folder" />} label={name} selected={sel?.t === 'cmCategory' && sel.name === name}
        onClick={pick} dataAttr={{ 'data-library-category': name }}
        drop={{ accepts: [CLASS_DRAG, 'application/x-batchlive-template'], onDrop: (type, value) => {
          if (type === CLASS_DRAG) alertResult(library.moveClass(value, name))
          else if (value === 'type:AI') create()
          else window.alert('Use the AI template to create an analog monitoring class.')
        } }}
        onContextMenu={e => { pick(); setMenu({ label: name, x: e.clientX, y: e.clientY, items: [
          { label: 'New Control Module Class...', onClick: () => useBatchUi.getState().openDialog({ t: 'newCmClass', category: name }) },
          { label: 'Create from ANALOG template', onClick: create },
          { label: 'New Category', onClick: () => newCategory(name) },
          { label: 'Rename...', onClick: async () => {
            const next = await askValue('Category name', name)
            if (next) alertResult(library.renameCategory(name, next))
          } },
          { label: 'Delete', onClick: async () => { if (await askConfirm('Delete category ' + name + '?')) alertResult(library.deleteCategory(name)) } }
        ] }) }}>
        {categories(name, level + 1)}
        <DeviceClassRows category={name} depth={level + 1} sel={batchSel} onSelect={onSelect} />
        {Object.values(library.classes).filter(cls => cls.category === name).map(cls => {
          const select = (): void => onSelect({ t: 'cmClass', name: cls.name })
          return <TreeRow key={cls.name} depth={level + 1} label={cls.name} sub="Control Module Class"
            selected={sel?.t === 'cmClass' && sel.name === cls.name} icon={<ModuleIcon kind="control" size={16} />}
            drag={{ type: CLASS_DRAG, value: cls.name }} dataAttr={{ 'data-cm-class': cls.name }}
            onClick={select} onDoubleClick={() => openStudio(cls.name)}
            onContextMenu={e => { select(); setMenu({ x: e.clientX, y: e.clientY, label: cls.name, items: [
              { label: 'Open with Control Studio', onClick: () => openStudio(cls.name) },
              { label: 'References...', onClick: select },
              { label: 'Copy As...', onClick: async () => {
                const next = await askValue('Name for the copy of the saved class', cls.name + '_2')
                if (!next) return
                const result = library.copyClass(cls.name, name, next)
                if (alertResult(result)) onSelect({ t: 'cmClass', name: result.value })
              } },
              { label: 'Rename...', onClick: async () => {
                const next = await askValue('Class name', cls.name)
                if (next) {
                  const r = library.renameClass(cls.name, next)
                  if (alertResult(r)) onSelect({ t: 'cmClass', name: r.value })
                }
              } },
              { label: 'Delete', onClick: async () => { if (await askConfirm('Delete class ' + cls.name + '?')) alertResult(library.deleteClass(cls.name)) } }
            ] }) }} />
        })}
      </TreeRow>
    })
  return <>
    <TreeRow depth={depth} label="Control Module Classes" icon={<DvIcon kind="folder" />}
      open={!!open.cmRoot} onToggle={() => toggle('cmRoot')} onClick={() => onSelect({ t: 'cmCategory', name: '' })}
      selected={sel?.t === 'cmCategory' && !sel.name}
      onContextMenu={e => setMenu({ x: e.clientX, y: e.clientY, label: 'Control Module Classes',
        items: [{ label: 'New Category', onClick: () => newCategory(null) }] })}>
      {categories(null, depth + 1)}
    </TreeRow>
    {units && <>
      <EmClassTree depth={depth} sel={batchSel} onSelect={onSelect} />
      {(['pcell', 'unit', 'phase'] as const).map(cls =>
        <BatchClassTree key={cls} depth={depth} cls={cls} sel={batchSel} onSelect={onSelect} />)}
    </>}
    {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
  </>
}

export function ClassReferences({ name }: { name: string }): JSX.Element {
  const lib = useLibrary()
  const areas = useStore(s => s.areas)
  const [area, setArea] = useState(areas[0] ?? '')
  const open = useUi(s => s.openClassStudio)
  return <>
    <div className="dvx-actions">
      <button className="tbtn sm" onClick={() => open(name)}>Open with Control Studio</button>
      <select aria-label="Instance plant area" value={area} onChange={e => setArea(e.target.value)}>
        {areas.map(a => <option key={a}>{a}</option>)}
      </select>
      <button className="tbtn sm" disabled={!areas.includes(area)} onClick={() => {
        const r = lib.createInstance(name, area)
        if (alertResult(r)) useUi.getState().focusExplorer(r.value)
      }}>Create Instance</button>
    </div>
    <table className="dvx-details"><thead><tr><th>Instance</th><th>Area</th></tr></thead><tbody>
      {Object.values(lib.instances).filter(m => m.className === name).map(m =>
        <tr key={m.tag} onDoubleClick={() => open(name, m.tag)}><td>{m.tag}</td><td>{m.area}</td></tr>)}
    </tbody></table>
  </>
}
