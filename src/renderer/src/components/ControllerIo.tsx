import { PLC_TABLE_LABEL, datasetDstName } from '../engine/serialIo'
import { useUi } from '../ui/uiStore'
import { useState } from 'react'
import { useStore } from '../engine/store'
import { askConfirm } from './AppNotices'
import { TreeRow as Row, DvIcon, useMenu, ContextMenu, type LibrarySelection } from './LibraryExplorer'
import { FieldbusTreeRows } from './FieldbusUi'
import { useSerialUi, serialCardsOf, slotName, SERIAL_PORT_IDS } from './SerialExplorerUi'

export function ControllerIo({ controller, depth, selection, onSelect }: {
  controller: string
  depth: number
  selection: LibrarySelection | null
  onSelect: (s: LibrarySelection) => void
}): JSX.Element {
  const serialCards = useStore(s => s.hardware.serialCards)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [menu, setMenu] = useMenu()
  const toggle = (id: string): void => setOpen(o => ({ ...o, [id]: !o[id] }))
  const tri = <span className="tv-pending" title="Download pending">&#9650;</span>
  const sep = { label: '', separator: true }
  return <>
    <Row depth={depth} label="I/O" icon={<DvIcon kind="folder" />} open={!!open.io}
      dataAttr={{ 'data-controller-io': controller }} onToggle={() => toggle('io')}
      onContextMenu={e => setMenu({ x: e.clientX, y: e.clientY, label: controller + ' I/O', items: [
        { label: 'New Card...', onClick: () => {
          setOpen(o => ({ ...o, io: true }))
          useSerialUi.getState().open({ t: 'newCard', controller })
        } },
        { label: 'Auto-Sense I/O Cards...', onClick: () => {
          if (!useStore.getState().autoSenseController(controller)) return
          const scan = useStore.getState().hardware.controllers[controller].lastAutoSense
          if (scan) window.alert(scan.channelsDetected + ' channels detected, ' + scan.unresolvedBindings.length + ' unresolved bindings.')
        } }
      ] })}>
        {serialCardsOf(serialCards, controller).map(card => <Row key={card.id} depth={depth + 1} open={!!open[card.id]} onToggle={() => toggle(card.id)} icon={<DvIcon kind="item" />}
          selected={selection?.kind === 'serial' && selection.id === `card:${card.id}`}
          onClick={() => onSelect({ kind: 'serial', id: `card:${card.id}`, label: slotName(card.slot) })}
          label={<span>{slotName(card.slot)}</span>} sub={`Serial card${card.placeholder ? ' (placeholder)' : ''}, 2 ports${card.deployed ? '' : ' · not downloaded'}`} dataAttr={{ 'data-io-serial-card': card.id }}
          pending={!card.deployed || JSON.stringify(card.deployed) !== JSON.stringify(card.configured) ? tri : undefined}
          onContextMenu={e => { onSelect({ kind: 'serial', id: `card:${card.id}`, label: slotName(card.slot) }); setMenu({ x: e.clientX, y: e.clientY, label: slotName(card.slot), items: [
            { label: 'Explore', onClick: () => toggle(card.id) },
            { label: 'Download ▸ Card...', onClick: () => useSerialUi.getState().open({ t: 'download', cardId: card.id }) },
            { label: 'Delete', danger: true, onClick: () => { void askConfirm(`Delete serial card ${slotName(card.slot)}?`).then(yes => { if (yes) { const err = useStore.getState().removeSerialCard(card.id); if (err) window.alert(err) } }) } },
            sep,
            { label: 'Properties', disabled: 'The ports are configured with Pn > Properties' }] }) }}>
          {SERIAL_PORT_IDS.map(portId => { const port = card.configured.ports[portId]; const devices = Object.values(port.devices)
            return <Row key={portId} depth={depth + 2} open={!!open[`${card.id}/${portId}`]} onToggle={devices.length ? () => toggle(`${card.id}/${portId}`) : undefined} icon={<DvIcon kind="item" />}
              selected={selection?.kind === 'serial' && selection.id === `port:${card.id}/${portId}`}
              onClick={() => onSelect({ kind: 'serial', id: `port:${card.id}/${portId}`, label: portId })}
              label={<span>{portId}</span>} sub={`Port · ${port.enabled ? 'enabled' : 'disabled'} · ${port.mode === 'MASTER' ? 'master' : 'slave'}`} dataAttr={{ 'data-serial-port': `${card.id}/${portId}` }}
              onDoubleClick={() => useSerialUi.getState().open({ t: 'port', cardId: card.id, port: portId })}
              onContextMenu={e => { onSelect({ kind: 'serial', id: `port:${card.id}/${portId}`, label: portId }); setMenu({ x: e.clientX, y: e.clientY, label: portId, items: [
                { label: 'Explore', onClick: () => toggle(`${card.id}/${portId}`) },
                { label: 'New Serial device', onClick: () => { setOpen(o => ({ ...o, [`${card.id}/${portId}`]: true })); useSerialUi.getState().open({ t: 'device', cardId: card.id, port: portId }) } },
                { label: 'Diagnose', onClick: () => useUi.getState().locateController(controller) },
                sep,
                { label: "What's this?", onClick: () => window.alert('Serial port — each port communicates with as many as 16 serial devices over RS232 (one device) or RS422/485.') },
                { label: 'Properties', onClick: () => useSerialUi.getState().open({ t: 'port', cardId: card.id, port: portId }) }] }) }}>
              {devices.map(dev => <Row key={dev.name} depth={depth + 3} open={!!open[`${card.id}/${portId}/${dev.name}`]} onToggle={Object.keys(dev.datasets).length ? () => toggle(`${card.id}/${portId}/${dev.name}`) : undefined}
                selected={selection?.kind === 'serial' && selection.id === `device:${card.id}/${portId}/${dev.name}`}
                onClick={() => onSelect({ kind: 'serial', id: `device:${card.id}/${portId}/${dev.name}`, label: dev.name })}
                icon={<DvIcon kind="item" />} label={<span>{dev.name}</span>} sub={`Serial I/O device · address ${dev.address}${dev.description ? ` · ${dev.description}` : ''}`}
                dataAttr={{ 'data-serial-device': `${card.id}/${portId}/${dev.name}` }}
                onDoubleClick={() => useSerialUi.getState().open({ t: 'device', cardId: card.id, port: portId, device: dev.name })}
                onContextMenu={e => { onSelect({ kind: 'serial', id: `device:${card.id}/${portId}/${dev.name}`, label: dev.name }); setMenu({ x: e.clientX, y: e.clientY, label: dev.name, items: [
                  { label: 'Explore', onClick: () => toggle(`${card.id}/${portId}/${dev.name}`) },
                  { label: 'New Dataset', onClick: () => { setOpen(o => ({ ...o, [`${card.id}/${portId}/${dev.name}`]: true })); useSerialUi.getState().open({ t: 'dataset', cardId: card.id, port: portId, device: dev.name }) } },
                  { label: 'Delete', danger: true, onClick: () => { const err = useStore.getState().removeSerialDevice(card.id, portId, dev.name); if (err) window.alert(err) } },
                  sep,
                  { label: 'Properties', onClick: () => useSerialUi.getState().open({ t: 'device', cardId: card.id, port: portId, device: dev.name }) }] }) }}>
                {Object.values(dev.datasets).map(ds => <Row key={ds.name} depth={depth + 4} icon={<DvIcon kind="item" />} label={<span>{ds.name}</span>}
                  selected={selection?.kind === 'serial' && selection.id === `dataset:${card.id}/${portId}/${dev.name}/${ds.name}`}
                  onClick={() => onSelect({ kind: 'serial', id: `dataset:${card.id}/${portId}/${dev.name}/${ds.name}`, label: ds.name })}
                  sub={`Dataset ${ds.tag} · ${ds.direction === 'OUTPUT' ? 'output' : 'input'} · ${PLC_TABLE_LABEL[ds.plcTable]} · ${datasetDstName(ds, 0)}`}
                  dataAttr={{ 'data-serial-dataset': `${card.id}/${portId}/${dev.name}/${ds.name}` }}
                  onDoubleClick={() => useSerialUi.getState().open({ t: 'dataset', cardId: card.id, port: portId, device: dev.name, dataset: ds.name })}
                  onContextMenu={e => { onSelect({ kind: 'serial', id: `dataset:${card.id}/${portId}/${dev.name}/${ds.name}`, label: ds.name }); setMenu({ x: e.clientX, y: e.clientY, label: ds.name, items: [
                    { label: 'Delete', danger: true, onClick: () => { const err = useStore.getState().removeSerialDataset(card.id, portId, dev.name, ds.name); if (err) window.alert(err) } },
                    sep,
                    { label: 'Properties', onClick: () => useSerialUi.getState().open({ t: 'dataset', cardId: card.id, port: portId, device: dev.name, dataset: ds.name }) }] }) }} />)}
              </Row>)}
            </Row> })}
        </Row>)}
        <FieldbusTreeRows controller={controller} depth={depth + 1} selection={selection} onSelect={onSelect} />
    </Row>
    {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
  </>
}
