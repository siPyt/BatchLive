import { useState } from 'react'
import { create } from 'zustand'
import { useStore } from '../engine/store'
import { useUi } from '../ui/uiStore'
import { useSystem } from '../engine/systemPreferences'
import { useSecurity } from '../engine/security'
import { usePictures } from '../engine/pictureStore'
import { SimulatorDialog } from './SimulatorDialog'
import { TreeRow, DvIcon, ContextMenu, type LibrarySelection } from './LibraryExplorer'
import { useSerialUi } from './SerialExplorerUi'
import * as act from '../engine/fieldbusActions'
import {
  BLOCK_EXEC_MS, DEVICE_ALARM_KINDS, FF_CATALOG, H1_LIMITS, H1_PORT_IDS, REQUESTED_MACROCYCLE_OPTIONS_MS, blockCounts, catalogEntry, h1PlacementError, linkCounts,
  macrocycleViewer, portMacrocycle,
  type DeviceAlarmKind, type FfDevice, type H1Card, type H1PortId
} from '../engine/fieldbus'
import { findFfDevice, rankPriority } from '../engine/deviceAlarms'

export type FbDlg =
  | { t: 'newCard'; controller: string }
  | { t: 'port'; cardId: string; port: H1PortId; tab?: 'General' | 'Advanced' }
  | { t: 'download'; cardId: string }
  | { t: 'alarm'; cardId: string; device: string; kind: DeviceAlarmKind }
  | { t: 'alarms'; cardId: string; device: string }
  | { t: 'device'; cardId: string; device: string }
  | { t: 'commission'; cardId: string; port: H1PortId; deviceId: string }
  | { t: 'compare'; cardId: string; device: string }
  | { t: 'auditDetail'; device: string; entry: number }
  | null
export const useFbUi = create<{ dlg: FbDlg; open: (d: NonNullable<FbDlg>) => void; close: () => void }>(set => ({ dlg: null, open: dlg => set({ dlg }), close: () => set({ dlg: null }) }))

const Err = ({ error }: { error: string | null }): JSX.Element | null => (error ? <p role="alert" className="lib-dlg-error">{error}</p> : null)
const slotLabel = (slot: number): string => `C${String(slot).padStart(2, '0')}`

export const ALARM_NAME: Record<DeviceAlarmKind, string> = { NOT_COMM: 'COMM_ALM', ABNORMAL: 'ABNORM_ALM', FAILED: 'FAIL_ALM', MAINTENANCE: 'MAINT_ALM', ADVISORY: 'ADVISE_ALM' }
const ALARM_ORDER: DeviceAlarmKind[] = ['ABNORMAL', 'ADVISORY', 'NOT_COMM', 'FAILED', 'MAINTENANCE']
const PRIORITY_RANK: Record<string, number> = { ADVISORY: 7, WARNING: 11, CRITICAL: 15, LOG: 4 }
export const priorityName = (rank: number): string => (rank <= 4 ? 'LOG' : rankPriority(rank))
const PRIORITY_ORDER = ['ADVISORY', 'CRITICAL', 'LOG', 'WARNING']

const useCards = (): H1Card[] => {
  const h1 = useStore(s => s.hardware.h1Cards)
  return Object.values(h1 ?? {})
}

// --- Add Card (p12-22) ----------------------------------------------------------

function NewCardDialog({ controller, onClose }: { controller: string; onClose: () => void }): JSX.Element {
  const hardware = useStore(s => s.hardware)
  const fieldbusOn = useSystem(s => s.features.fieldbus)
  const taken = new Set([
    ...Object.values(hardware.traditionalCards ?? {}).filter(c => !c.serial && !c.fieldbus && c.controllerTag === controller).map(c => c.slot),
    ...Object.values(hardware.serialCards ?? {}).filter(c => c.controllerTag === controller).map(c => c.slot),
    ...Object.values(hardware.h1Cards ?? {}).filter(c => c.controllerTag === controller).flatMap(c => (c.partnerSlot ? [c.slot, c.partnerSlot] : [c.slot]))
  ])
  const free = [1, 2, 3, 4, 5, 6, 7, 8].filter(n => !taken.has(n))
  const [cardClass, setCardClass] = useState(fieldbusOn ? 'Fieldbus' : 'Serial')
  const [redundant, setRedundant] = useState(false)
  const [slot, setSlot] = useState(free.includes(5) ? 5 : free[0] ?? 5)
  const [error, setError] = useState<string | null>(null)
  const slotChoices = redundant ? free.filter(n => n % 2 === 1 && free.includes(n + 1)) : free
  const shownSlot = slotChoices.includes(slot) ? slot : slotChoices[0] ?? slot
  const submit = (): void => {
    if (cardClass === 'Serial') { onClose(); useSerialUi.getState().open({ t: 'newCard', controller }); return }
    const e = act.addH1Card(controller, shownSlot, redundant)
    if (e) { setError(e); return }
    act.enableDeviceAlarms(`${controller}/${slotLabel(shownSlot)}`, true)
    onClose()
  }
  return <SimulatorDialog className="module-download-dialog dvd" label="Add card" onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      <label>Card class:<select aria-label="Card class" value={cardClass} onChange={e => { setCardClass(e.target.value); setError(null) }}>
        <option value="Fieldbus">Bus Cards</option><option value="Serial">Serial Cards</option></select></label>
      <label>Card type:<select aria-label="Card type" value={cardClass === 'Fieldbus' ? 'Fieldbus H1, 2 Ports' : '2 Ports, Programmable, RS232|RS485'} disabled={cardClass !== 'Fieldbus'} onChange={() => undefined}>
        {cardClass === 'Fieldbus' ? <option value="Fieldbus H1, 2 Ports">Fieldbus H1, 2 Ports</option> : <option value="2 Ports, Programmable, RS232|RS485">2 Ports, Programmable, RS232|RS485</option>}</select></label>
      <label>Card series:<select aria-label="Card series" value="Series 2" disabled onChange={() => undefined}><option value="Series 2">Series 2</option></select></label>
      <label>Card functionality:<select aria-label="Card functionality" value="+ Device Alerts / + Redundancy" disabled onChange={() => undefined}><option value="+ Device Alerts / + Redundancy">+ Device Alerts / + Redundancy</option></select></label>
      <label>Slot:<select aria-label="Slot" value={shownSlot} onChange={e => setSlot(Number(e.target.value))}>
        {slotChoices.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <label className="lib-dlg-check"><input type="checkbox" aria-label="Card is redundant" checked={redundant} disabled={cardClass !== 'Fieldbus'}
        onChange={e => setRedundant(e.target.checked)} /> Card is redundant</label>
      <p className="exp-hint">I/O redundancy is available for Series 2 cards only. With Card is redundant selected, the next available odd-numbered slot appears. Slot {shownSlot} becomes {slotLabel(shownSlot)}.</p>
      {cardClass === 'Fieldbus' && !fieldbusOn && <p className="exp-hint">FOUNDATION fieldbus is not enabled yet: use System Preferences, then shut down and reconnect the database server.</p>}
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={submit}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div><Err error={error} />
  </SimulatorDialog>
}

// --- Port Properties (pp 12-23 .. 12-30) -----------------------------------------

const REQUESTED_LABEL = (ms: number): string => (ms < 1000 ? `${ms} ms` : `${ms / 1000} sec`)

function ScheduleDialog({ cardId, port: portId, onClose }: { cardId: string; port: H1PortId; onClose: () => void }): JSX.Element | null {
  const card = useStore(s => s.hardware.h1Cards?.[cardId])
  if (!card) return null
  const port = card.ports[portId]
  const m = portMacrocycle(port)
  const rows = macrocycleViewer(port).rows
  let offset = 0
  const span = Math.max(m.actualMs, 100)
  const cdMs = Math.max(port.minCdSpacingMs, 15)
  const ticks = [0, Math.round(span * 0.25), Math.round(span * 0.5), Math.round(span * 0.75), span]

  return (
    <SimulatorDialog className="module-download-dialog dvd dvd-wide" label={`Schedule - ${portId} (${cardId})`} onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel" data-schedule style={{ minWidth: 560 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <b>Calculated Macrocycle Time: {m.calculatedMs} ms</b> &nbsp;|&nbsp;{' '}
            <b>Requested Macrocycle Time: {port.moduleDriven ? 'Module-driven' : `${m.requestedMs} ms`}</b>
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 11 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <i style={{ display: 'inline-block', width: 14, height: 10, background: '#94a3b8', border: '1px solid #334155' }} />
              Block Execution
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <i
                style={{
                  display: 'inline-block',
                  width: 14,
                  height: 10,
                  background: 'repeating-linear-gradient(45deg, #f97316, #f97316 2.5px, #fed7aa 2.5px, #fed7aa 5px)',
                  border: '1px solid #9a3412'
                }}
              />
              Scheduled Communications (CD)
            </span>
          </div>
        </div>

        <div className="fb-sched" style={{ border: '1px solid #64748b', background: '#ffffff', marginTop: 6 }}>
          {/* Yellow Millisecond Ruler (Slide 12-30) */}
          <div
            className="fb-sched-head"
            style={{
              display: 'grid',
              gridTemplateColumns: '100px 150px 1fr',
              background: '#fef08a',
              borderBottom: '1px solid #64748b',
              fontSize: 11,
              fontWeight: 700,
              color: '#0f172a'
            }}
          >
            <span style={{ padding: '4px 6px', borderRight: '1px solid #94a3b8' }}>Module</span>
            <span style={{ padding: '4px 6px', borderRight: '1px solid #94a3b8' }}>Block (Device/Block Tag)</span>
            <span style={{ position: 'relative', padding: '4px 8px', display: 'flex', justifyContent: 'space-between' }}>
              {ticks.map((t, i) => (
                <span key={i}>{t} ms</span>
              ))}
            </span>
          </div>

          {rows.length === 0 && (
            <div className="exp-hint" style={{ padding: '12px 10px' }}>
              No function blocks are scheduled on {portId} yet. Commission a Fieldbus device and assign function blocks to see gray Block Execution bars and orange Compel Data (CD) communication bars on the macrocycle ruler.
            </div>
          )}

          {rows.flatMap(r =>
            r.blocks.map(b => {
              const [dev, blk] = b.split('/')
              const blockObj = port.devices[dev]?.blocks.find(x => x.tag === blk)
              const type = blockObj?.type ?? 'AI'
              const execMs = BLOCK_EXEC_MS[type]
              const execLeft = (offset / span) * 100
              const execW = (execMs / span) * 100
              const hasBusCd =
                blockObj?.executesIn === 'DEVICE' ||
                port.links.some(l => (l.from.owner === dev && l.from.block === blk) || (l.to.owner === dev && l.to.block === blk))
              const cdLeft = ((offset + execMs) / span) * 100
              const cdW = (cdMs / span) * 100
              offset += execMs + (hasBusCd ? cdMs : 5)

              return (
                <div
                  key={b}
                  className="fb-sched-row"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '100px 150px 1fr',
                    borderBottom: '1px solid #e2e8f0',
                    fontSize: 11,
                    alignItems: 'center'
                  }}
                >
                  <span style={{ padding: '4px 6px', borderRight: '1px solid #cbd5e1', color: '#334155' }}>
                    {dev} ({r.bandMs / 1000}s)
                  </span>
                  <span style={{ padding: '4px 6px', borderRight: '1px solid #cbd5e1', fontWeight: 700 }}>
                    {b}
                  </span>
                  <span
                    className="fb-sched-track"
                    style={{
                      position: 'relative',
                      height: 18,
                      margin: '2px 6px',
                      background: 'repeating-linear-gradient(90deg, #f8fafc, #f8fafc 24.5%, #e2e8f0 25%)'
                    }}
                  >
                    <i
                      title={`${b} execution (${execMs} ms)`}
                      style={{
                        position: 'absolute',
                        top: 2,
                        bottom: 2,
                        left: `${Math.min(execLeft, 96)}%`,
                        width: `${Math.max(execW, 2.2)}%`,
                        background: '#94a3b8',
                        border: '1px solid #334155'
                      }}
                    />
                    {hasBusCd && (
                      <i
                        title={`${b} Compel Data (CD) scheduled transfer (${cdMs} ms)`}
                        style={{
                          position: 'absolute',
                          top: 2,
                          bottom: 2,
                          left: `${Math.min(cdLeft, 97)}%`,
                          width: `${Math.max(cdW, 1.8)}%`,
                          background: 'repeating-linear-gradient(45deg, #f97316, #f97316 2.5px, #fed7aa 2.5px, #fed7aa 5px)',
                          border: '1px solid #9a3412'
                        }}
                      />
                    )}
                  </span>
                </div>
              )
            })
          )}
        </div>
      </div>
      <div className="dvd-buttons"><button className="tbtn sm" onClick={onClose}>Close</button></div>
    </SimulatorDialog>
  )
}

function PortDialog({ cardId, port: portId, tab: startTab, onClose }: { cardId: string; port: H1PortId; tab?: 'General' | 'Advanced'; onClose: () => void }): JSX.Element | null {
  const card = useStore(s => s.hardware.h1Cards?.[cardId])
  const user = useSecurity((s) => s.currentUser).toUpperCase()
  const [tab, setTab] = useState<'General' | 'Advanced'>(startTab ?? 'General')
  const port0 = card?.ports[portId]
  const [enabled, setEnabled] = useState(port0?.enabled ?? false)
  const [description, setDescription] = useState(port0?.description ?? '')
  const [requested, setRequested] = useState<string>(port0?.moduleDriven ? 'Module-driven' : REQUESTED_LABEL(port0?.requestedMacrocycleMs ?? 1000))
  const [minCd, setMinCd] = useState(String(port0?.minCdSpacingMs ?? 20))
  const [error, setError] = useState<string | null>(null)
  const [schedule, setSchedule] = useState(false)
  if (!card || !port0) return null
  const moduleDriven = requested === 'Module-driven'
  const requestedMs = moduleDriven ? port0.requestedMacrocycleMs : REQUESTED_MACROCYCLE_OPTIONS_MS.find(ms => REQUESTED_LABEL(ms) === requested) ?? port0.requestedMacrocycleMs
  const cd = Number(minCd)
  const preview = { ...port0, requestedMacrocycleMs: requestedMs, minCdSpacingMs: Number.isFinite(cd) ? cd : port0.minCdSpacingMs }
  const calc = portMacrocycle(preview)
  const counts = linkCounts(port0)
  const blocks = Object.values(port0.devices).flatMap(d => d.blocks)
  const deviceBlocks = blocks.filter(b => b.executesIn === 'DEVICE').length
  const cardBlocks = blocks.filter(b => b.executesIn === 'CARD').length
  const total = blockCounts(card)
  const submit = (): void => {
    if (!Number.isInteger(cd)) { setError('Minimum schedule spacing must be a whole number of milliseconds'); return }
    const e = act.configureH1Port(cardId, portId, { enabled, description, requestedMacrocycleMs: requestedMs, moduleDriven, minCdSpacingMs: cd })
    if (e) setError(e); else onClose()
  }
  return <SimulatorDialog className="module-download-dialog dvd dvd-wide" label={`${portId} Properties`} onClose={onClose}>
    <div className="dvd-tabs" role="tablist">{(['General', 'Advanced'] as const).map(t => <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
    <div className="lib-dlg-fields dvd-panel">
      {tab === 'General' && <>
        <p>Object type: Fieldbus Port</p>
        <p>Modified by: {user}</p>
        <label className="lib-dlg-check"><input type="checkbox" aria-label="Enabled" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Enabled</label>
        <label>Description:<input aria-label="Description" maxLength={255} value={description} onChange={e => setDescription(e.target.value)} /></label>
        <fieldset className="lib-dlg-props"><legend>Schedule Macrocycle</legend>
          <label>Requested macrocycle:<select aria-label="Requested macrocycle" value={requested} onChange={e => setRequested(e.target.value)}>
            {[...REQUESTED_MACROCYCLE_OPTIONS_MS.map(REQUESTED_LABEL), 'Module-driven'].map(o => <option key={o}>{o}</option>)}</select></label>
          <label>Calculated macrocycle (ms):<input aria-label="Calculated macrocycle (ms)" readOnly value={moduleDriven ? Math.max(...[calc.calculatedMs, ...macrocycleViewer(port0).rows.map(r => r.calculatedMs)]) : calc.calculatedMs} /></label>
          <p className="exp-hint">The calculated macrocycle will be updated when the OK button is clicked.</p>
        </fieldset>
      </>}
      {tab === 'Advanced' && <fieldset className="lib-dlg-props"><legend>Schedule</legend>
        <label>Minimum schedule spacing (ms):<input aria-label="Minimum schedule spacing (ms)" type="number" min={0} max={H1_LIMITS.maxCdSpacingMs} value={minCd} onChange={e => setMinCd(e.target.value)} /></label>
        <table className="fb-limits" aria-label="Resource limits"><thead><tr><th /><th>Configured</th><th>Maximum</th></tr></thead><tbody>
          <tr><td>Publisher:</td><td data-field="publisher">{counts.publishers}</td><td>{H1_LIMITS.publishers}</td></tr>
          <tr><td>Subscriber:</td><td data-field="subscriber">{counts.subscribers}</td><td>{H1_LIMITS.subscribers}</td></tr>
          <tr><td>Total VCRs:</td><td data-field="vcrs">{counts.total}</td><td>{H1_LIMITS.totalVcrs}</td></tr>
          <tr><td>Device Blocks:</td><td data-field="deviceBlocks">{deviceBlocks}</td><td>{H1_LIMITS.deviceBlocks}</td></tr>
          <tr><td>H1 Card Block:</td><td data-field="cardBlocks">{cardBlocks}</td><td>{H1_LIMITS.cardBlocks}</td></tr>
        </tbody></table>
        <label className="lib-dlg-check"><input type="checkbox" disabled checked={true} readOnly /> Link master enabled</label>
        <div className="dvd-buttons"><button className="tbtn sm" onClick={() => setSchedule(true)}>View Schedule</button></div>
        <p className="exp-hint">Per card the limits are {H1_LIMITS.totalBlocks} blocks ({total.device} device and {total.card} card blocks configured). Reducing the spacing can cause communication problems.</p>
      </fieldset>}
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={submit}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div><Err error={error} />
    {schedule && <ScheduleDialog cardId={cardId} port={portId} onClose={() => setSchedule(false)} />}
  </SimulatorDialog>
}

// --- Download ▸ Card (Step 5, p12-33) ---------------------------------------------

function DownloadDialog({ cardId, onClose }: { cardId: string; onClose: () => void }): JSX.Element | null {
  const card = useStore(s => s.hardware.h1Cards?.[cardId])
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!card) return null
  const run = (): void => { const e = act.downloadH1Card(cardId); if (e) setError(e); else setDone(true) }
  return <SimulatorDialog className="module-download-dialog dvd" label={`Download ${slotLabel(card.slot)}`} onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      {!done ? <p>Download {slotLabel(card.slot)} ({card.id}) to the controller? The ports and their macrocycle schedules become active.</p>
        : <><p role="status" data-download-done>Downloading Selected Objects: download of {slotLabel(card.slot)} completed, 0 Error(s).</p>
          <ul aria-label="Downloading Selected Objects">{H1_PORT_IDS.map(p => <li key={p}>✓ {p} ({card.ports[p].enabled ? 'enabled' : 'disabled'})</li>)}</ul></>}
    </div>
    <div className="dvd-buttons">{!done ? <><button className="tbtn sm" onClick={run}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></> : <button className="tbtn sm" onClick={onClose}>Close</button>}</div><Err error={error} />
  </SimulatorDialog>
}

// --- Fieldbus Device Alarms (pp 13-8 .. 13-15) ------------------------------------

function PriorityEditor({ rank, onChange, label }: { rank: number; onChange: (rank: number) => void; label: string }): JSX.Element {
  return <select aria-label={label} value={priorityName(rank)} onChange={e => onChange(PRIORITY_RANK[e.target.value])}>{PRIORITY_ORDER.map(p => <option key={p}>{p}</option>)}</select>
}

function AlarmDialog({ cardId, device: tag, kind, onClose }: { cardId: string; device: string; kind: DeviceAlarmKind; onClose: () => void }): JSX.Element | null {
  const found = findFfDevice(useStore(s => s.hardware), tag)
  const setting = found?.device.alarms.settings[kind]
  const [enabled, setEnabled] = useState(setting?.enabled ?? false)
  const [rank, setRank] = useState(setting?.rank ?? 7)
  const [error, setError] = useState<string | null>(null)
  if (!found || !setting) return null
  const submit = (): void => { const e = act.configureDeviceAlarm(cardId, tag, kind, { enabled, rank }); if (e) setError(e); else onClose() }
  return <SimulatorDialog className="module-download-dialog dvd" label={`${ALARM_NAME[kind]} Properties`} onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      <p>Object type: Fieldbus Device Alarm</p>
      <label className="lib-dlg-check"><input type="checkbox" aria-label="Enabled" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Enabled</label>
      <label>Priority:<PriorityEditor rank={rank} onChange={setRank} label="Priority" /></label>
      <fieldset className="lib-dlg-props"><legend>Alarm Suppression Timeout</legend>
        <div className="dvd-inline"><label>Days:<input aria-label="Days" type="number" value={999} readOnly /></label><label>Hours:<input aria-label="Hours" type="number" value={0} readOnly /></label>
          <label>Minutes:<input aria-label="Minutes" type="number" value={0} readOnly /></label></div></fieldset>
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={submit}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div><Err error={error} />
  </SimulatorDialog>
}

/** Properties of the Fieldbus Device Alarms node (p13-9): every alarm of the device with its Enabled box and Priority. */
function AlarmsDialog({ cardId, device: tag, onClose }: { cardId: string; device: string; onClose: () => void }): JSX.Element | null {
  const found = findFfDevice(useStore(s => s.hardware), tag)
  const [draft, setDraft] = useState(() => Object.fromEntries(DEVICE_ALARM_KINDS.map(k => [k, { ...(found?.device.alarms.settings[k] ?? { enabled: false, rank: 7 }) }])) as Record<DeviceAlarmKind, { enabled: boolean; rank: number }>)
  const [error, setError] = useState<string | null>(null)
  if (!found) return null
  const submit = (): void => {
    for (const k of DEVICE_ALARM_KINDS) {
      const cur = found.device.alarms.settings[k]
      if (cur.enabled === draft[k].enabled && cur.rank === draft[k].rank) continue
      const e = act.configureDeviceAlarm(cardId, tag, k, draft[k])
      if (e) { setError(e); return }
    }
    onClose()
  }
  return <SimulatorDialog className="module-download-dialog dvd dvd-wide" label="Fieldbus Device Alarms Properties" onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      <p>Object type: Fieldbus Device Alarms ({tag})</p>
      <table className="fb-limits"><thead><tr><th>Name</th><th>Enabled</th><th>Priority</th></tr></thead><tbody>
        {ALARM_ORDER.map(k => <tr key={k}><td>{ALARM_NAME[k]}</td>
          <td><input type="checkbox" aria-label={`${ALARM_NAME[k]} enabled`} checked={draft[k].enabled} onChange={e => setDraft({ ...draft, [k]: { ...draft[k], enabled: e.target.checked } })} /></td>
          <td><PriorityEditor rank={draft[k].rank} label={`${ALARM_NAME[k]} priority`} onChange={rank => setDraft({ ...draft, [k]: { ...draft[k], rank } })} /></td></tr>)}
      </tbody></table>
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={submit}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div><Err error={error} />
  </SimulatorDialog>
}

// --- Fieldbus Device Properties (pp 13-16 .. 13-19) ---------------------------------

function DeviceDialog({ cardId, device: tag, onClose }: { cardId: string; device: string; onClose: () => void }): JSX.Element | null {
  const found = findFfDevice(useStore(s => s.hardware), tag)
  const modules = useStore(s => s.modules)
  const hardware = useStore(s => s.hardware)
  const pictures = usePictures(s => s.pictures)
  const user = useSecurity(s => s.currentUser).toUpperCase()
  const [tab, setTab] = useState<'General' | 'Alarms & Displays'>('General')
  const card = found?.card
  const device = found?.device
  const [alarmsOn, setAlarmsOn] = useState(card?.deviceAlarms ?? false)
  const [reannounce, setReannounce] = useState(device?.alarms.reannunciate ?? false)
  const [manual, setManual] = useState(device?.alarms.areaMode === 'MODULE')
  const [areaModule, setAreaModule] = useState(device?.alarms.areaModule ?? '')
  const [primary, setPrimary] = useState(device?.alarms.primaryDisplay ?? '')
  const [browsePrimary, setBrowsePrimary] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!found || !card || !device) return null
  const entry = catalogEntry(device.catalogId)
  const supportsReannounce = !!entry?.reannunciation
  const area = manual ? (areaModule ? modules[areaModule]?.area : undefined) : hardware.controllerAreas?.[card.controllerTag]
  const lastMod = device.history.length ? new Date(device.history[device.history.length - 1].time).toLocaleString() : 'Session'
  const lastUser = device.history.length ? device.history[device.history.length - 1].user : user
  const picNames = Object.keys(pictures).sort()
  const submit = (): void => {
    const steps: (string | null)[] = [
      act.enableDeviceAlarms(cardId, alarmsOn),
      manual ? act.setDeviceAlarmArea(cardId, tag, 'MODULE', areaModule) : act.setDeviceAlarmArea(cardId, tag, 'CONTROLLER'),
      reannounce !== device.alarms.reannunciate ? act.setDeviceReannunciation(cardId, tag, reannounce, device.alarms.reannounceSeconds) : null,
      primary.trim().toUpperCase() !== device.alarms.primaryDisplay ? act.setDevicePrimaryDisplay(cardId, tag, primary) : null
    ]
    const e = steps.find(Boolean) ?? null
    if (e) setError(e); else onClose()
  }
  return <SimulatorDialog className="module-download-dialog dvd dvd-wide" label={`${tag} Properties`} onClose={onClose}>
    <div className="dvd-tabs" role="tablist">{(['General', 'Alarms & Displays'] as const).map(t => <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
    <div className="lib-dlg-fields dvd-panel">
      {tab === 'General' && <>
        <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '5px 8px', alignItems: 'center', fontSize: 11.5 }}>
          <span>Object type:</span><b>Fieldbus Device ({device.state.charAt(0) + device.state.slice(1).toLowerCase()})</b>
          <span>Modified:</span><span>{lastMod}</span>
          <span>Modified by:</span><span>{lastUser}</span>
          <span>Device tag:</span><input aria-label="General device tag" readOnly value={tag} />
          <span>Description:</span><input aria-label="General description" readOnly value={entry?.model ?? 'Fieldbus Device'} />
          <span>Device ID:</span><input aria-label="General device ID" readOnly value={device.deviceId || '(Unassigned placeholder)'} />
          <span>Address:</span><input aria-label="General node address" readOnly value={String(device.address)} />
          <span>Manufacturer:</span><input aria-label="General manufacturer" readOnly value={entry?.manufacturer ?? 'Emerson / Rosemount'} />
          <span>Device type:</span><input aria-label="General device type" readOnly value={entry?.model ?? device.catalogId} />
          <span>Device revision:</span><input aria-label="General device revision" readOnly value={`Dev Rev ${device.deviceRevision} / DD Rev ${device.ddRevision}`} />
        </div>
        <label className="lib-dlg-check" style={{ marginTop: 6 }}>
          <input type="checkbox" aria-label="Use as backup link master" disabled checked={false} readOnly /> Use as backup link master
        </label>
        <p className="exp-hint">Select the Alarms &amp; Displays tab to enable PlantWeb device alarms, assign area association, or pick the Primary Control display.</p>
      </>}
      {tab === 'Alarms & Displays' && <>
        <label className="lib-dlg-check"><input type="checkbox" aria-label="Enable Device Alarms" checked={alarmsOn} onChange={e => setAlarmsOn(e.target.checked)} /> Enable Device Alarms</label>
        <label className="lib-dlg-check"><input type="checkbox" aria-label="Enable Device Alert Re-annunciation" checked={reannounce} disabled={!supportsReannounce} onChange={e => setReannounce(e.target.checked)} /> Enable Device Alert Re-annunciation</label>
        <label className="lib-dlg-check"><input type="checkbox" aria-label="Manually select object used for area association" checked={manual} onChange={e => setManual(e.target.checked)} /> Manually select object used for area association</label>
        <label>Associate Alarms &amp; Events with Area or Module:<select aria-label="Associate Alarms and Events with Area or Module" disabled={!manual} value={areaModule} onChange={e => setAreaModule(e.target.value)}>
          <option value="">(select a module)</option>{Object.keys(modules).sort().map(m => <option key={m}>{m}</option>)}</select></label>
        <label>All device alarms associated with area:<input aria-label="All device alarms associated with area" readOnly value={area ?? ''} /></label>
        <fieldset className="lib-dlg-props"><legend>Displays</legend>
          <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr auto', gap: 6, alignItems: 'center', marginBottom: 6 }}>
            <span>Primary control:</span>
            <input aria-label="Primary control" value={primary} onChange={e => setPrimary(e.target.value)} placeholder="e.g. TANK101" />
            <button type="button" className="tbtn sm" onClick={() => setBrowsePrimary(b => !b)}>Browse...</button>
          </div>
          {browsePrimary && (
            <div style={{ background: '#fff', border: '1px solid #94a3b8', padding: 4, maxHeight: 90, overflowY: 'auto', marginBottom: 6 }}>
              {picNames.map(p => (
                <div
                  key={p}
                  role="option"
                  aria-selected={primary.toUpperCase() === p}
                  style={{ padding: '2px 6px', cursor: 'pointer', fontSize: 11, background: primary.toUpperCase() === p ? '#0a246a' : 'transparent', color: primary.toUpperCase() === p ? '#fff' : '#0f172a' }}
                  onClick={() => { setPrimary(p); setBrowsePrimary(false) }}
                >
                  {p}.grf
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 6, alignItems: 'center' }}>
            <span>Faceplate:</span>
            <input aria-label="Faceplate" readOnly value="FFDEV_fp" />
          </div>
        </fieldset>
      </>}
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={submit}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div><Err error={error} />
  </SimulatorDialog>
}

function CommissionDialog({ cardId, port, deviceId, onClose }: { cardId: string; port: H1PortId; deviceId: string; onClose: () => void }): JSX.Element | null {
  const card = useStore(s => s.hardware.h1Cards?.[cardId])
  const [tag, setTag] = useState('TT1')
  const [error, setError] = useState<string | null>(null)
  const physical = card?.field[deviceId]
  if (!card || !physical) return null
  const submit = (): void => {
    const e = act.addFfDevice(cardId, port, tag.trim(), physical.address, physical.catalogId, physical.deviceRevision, physical.ddRevision) ?? act.commissionFfDevice(cardId, tag.trim(), deviceId, 'Commissioned from DeltaV Explorer')
    if (e) setError(e); else onClose()
  }
  return <SimulatorDialog className="module-download-dialog dvd" label="Commission Fieldbus Device" onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      <p>Device {deviceId} ({catalogEntry(physical.catalogId)?.model}) at node address {physical.address} on {port}.</p>
      <label>Device tag:<input aria-label="Device tag" maxLength={16} value={tag} onChange={e => setTag(e.target.value)} /></label>
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={submit}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div><Err error={error} />
  </SimulatorDialog>
}

/** Compare Devices & Compare Configurations (DV09-127, pp 13-36 .. 13-39): Browse, Current vs. Historical snapshots, green difference tabs, yellow staged transfer highlights, ◄ / ◄◄ transfer, Reason, Apply/OK. */
function CompareDialog({ cardId, device: tag, onClose }: { cardId: string; device: string; onClose: () => void }): JSX.Element | null {
  const hardware = useStore(s => s.hardware)
  useStore(s => s.rev)
  const [to, setTo] = useState(tag)
  const [browsing, setBrowsing] = useState(false)
  const [step, setStep] = useState<'pick' | 'result'>('pick')
  const [leftHistory, setLeftHistory] = useState<number | undefined>(undefined)
  const [rightHistory, setRightHistory] = useState<number | undefined>(undefined)
  const [stagedKeys, setStagedKeys] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState('RESOURCE')

  const allDevices = Object.values(hardware.h1Cards ?? {}).flatMap(c =>
    H1_PORT_IDS.flatMap(p =>
      Object.values(c.ports[p].devices).map(d => ({
        cardId: c.id,
        portId: p,
        device: d,
        model: catalogEntry(d.catalogId)?.model ?? d.catalogId
      }))
    )
  )
  const known = allDevices.map(x => x.device.tag)
  const leftFound = findFfDevice(hardware, tag)
  if (!leftFound) return null

  const startCompare = (): void => {
    const other = findFfDevice(hardware, to.trim())
    if (!other) {
      setError(`Device ${to.trim() || '(blank)'} was not found in the DeltaV system`)
      return
    }
    const defaultRightHist =
      other.device.tag === tag && other.device.history.length > 0
        ? other.device.history[0].id
        : undefined
    const r = act.compareFfDevices(
      { cardId: leftFound.card.id, tag: leftFound.device.tag, history: undefined },
      { cardId: other.card.id, tag: other.device.tag, history: defaultRightHist }
    )
    if ('error' in r) {
      setError(r.error)
      return
    }
    setLeftHistory(undefined)
    setRightHistory(defaultRightHist)
    setStagedKeys([])
    setNotice(null)
    setError(null)
    setTab('RESOURCE')
    setStep('result')
    useStore.getState().logEvent('DIAGNOSTIC', tag, `Compare Devices: ${tag} with ${other.device.tag}: ${r.differences.length} difference(s)`)
  }

  if (step === 'pick') {
    return (
      <SimulatorDialog className="module-download-dialog dvd dvd-wide" label="Compare Devices" onClose={onClose}>
        <div className="lib-dlg-fields dvd-panel" style={{ minWidth: 400 }}>
          <label>
            Compare:
            <input aria-label="Compare" readOnly value={tag} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '85px 1fr auto', gap: 6, alignItems: 'center' }}>
            <span>To:</span>
            <input
              aria-label="To"
              list="fb-compare-tags"
              value={to}
              onChange={e => { setTo(e.target.value); setError(null) }}
            />
            <button type="button" className="tbtn sm" onClick={() => setBrowsing(b => !b)}>
              Browse...
            </button>
          </div>
          <datalist id="fb-compare-tags">{known.map(k => <option key={k} value={k} />)}</datalist>

          {browsing && (
            <div
              role="listbox"
              aria-label="Browse Fieldbus Devices"
              style={{
                background: '#ffffff',
                border: '1px inset #94a3b8',
                maxHeight: 140,
                overflowY: 'auto',
                padding: 3
              }}
            >
              {allDevices.map(item => {
                const isSel = to.trim().toUpperCase() === item.device.tag.toUpperCase()
                return (
                  <div
                    key={`${item.cardId}/${item.device.tag}`}
                    role="option"
                    aria-selected={isSel}
                    data-compare-pick={item.device.tag}
                    onClick={() => { setTo(item.device.tag); setError(null) }}
                    onDoubleClick={() => { setTo(item.device.tag); setBrowsing(false); setError(null) }}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '3px 6px',
                      cursor: 'pointer',
                      fontSize: 11.5,
                      background: isSel ? '#0a246a' : 'transparent',
                      color: isSel ? '#ffffff' : '#0f172a'
                    }}
                  >
                    <span style={{ fontWeight: 700 }}>{item.device.tag}</span>
                    <span style={{ fontSize: 10.5, opacity: isSel ? 0.9 : 0.75 }}>
                      {item.model} · Rev {item.device.deviceRevision} · {item.device.state} ({item.cardId}/{item.portId})
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          <p className="exp-hint">
            The To: field defaults to {tag} (allowing Current vs. Historical Audit Trail configuration comparison). Click Browse... or type another compatible device/placeholder tag ({known.join(', ') || 'none'}) to compare two devices.
          </p>
        </div>
        <div className="dvd-buttons">
          <button className="tbtn sm" onClick={startCompare}>OK</button>
          <button className="tbtn sm" onClick={onClose}>Cancel</button>
        </div>
        <Err error={error} />
      </SimulatorDialog>
    )
  }

  const rightFound = findFfDevice(hardware, to.trim()) ?? leftFound
  const cmp = act.compareFfDevices(
    { cardId: leftFound.card.id, tag: leftFound.device.tag, history: leftHistory },
    { cardId: rightFound.card.id, tag: rightFound.device.tag, history: rightHistory }
  )
  const list = 'differences' in cmp ? cmp.differences : []
  const cmpErr = 'error' in cmp ? cmp.error : null

  const allScopes = [
    { key: 'RESOURCE', label: 'Resource' },
    ...leftFound.device.transducers.map(t => ({ key: t.tag, label: t.tag })),
    ...leftFound.device.blocks.map(b => ({ key: b.tag, label: `${b.tag} (${b.type})` }))
  ]
  for (const d of list) {
    if (!allScopes.some(s => s.key === d.scope)) allScopes.push({ key: d.scope, label: d.scope })
  }

  const shown = list.filter(d => d.scope === tab)
  const canTransfer = leftHistory === undefined // Current left configuration is writable; historical snapshots are read-only
  const keyOf = (d: { scope: string; parameter: string }): string => `${d.scope}/${d.parameter}`

  const toggleStage = (k: string): void => {
    setError(null)
    setNotice(null)
    setStagedKeys(prev => (prev.includes(k) ? prev.filter(x => x !== k) : [...prev, k]))
  }

  const stageScope = (scopeKey: string): void => {
    const keys = list.filter(d => d.scope === scopeKey).map(keyOf)
    setStagedKeys(prev => Array.from(new Set([...prev, ...keys])))
    setError(null)
    setNotice(null)
  }

  const stageAll = (): void => {
    setStagedKeys(list.map(keyOf))
    setError(null)
    setNotice(null)
  }

  const performTransfer = (closeAfter: boolean): void => {
    if (stagedKeys.length === 0) {
      if (closeAfter) onClose()
      return
    }
    const err = act.transferFfValues(
      { cardId: rightFound.card.id, tag: rightFound.device.tag, history: rightHistory },
      { cardId: leftFound.card.id, tag: leftFound.device.tag },
      stagedKeys,
      reason
    )
    if (err) {
      setError(err)
      return
    }
    setError(null)
    setNotice(`Transferred ${stagedKeys.length} parameter(s) into ${leftFound.device.tag}.`)
    setStagedKeys([])
    if (closeAfter) onClose()
  }

  return (
    <SimulatorDialog className="module-download-dialog dvd dvd-wide" label="Compare Configurations" onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel" style={{ minWidth: 560, maxWidth: '100%', boxSizing: 'border-box' }}>
        {/* Left & Right Device + Current/Historical Time selectors */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10, background: '#f8fafc', border: '1px solid #cbd5e1', padding: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 11.5, marginBottom: 4 }}>
              Target (Left): {leftFound.device.tag} ({leftFound.device.state})
            </div>
            <label style={{ fontSize: 11, display: 'block' }}>
              Time:{' '}
              <select
                aria-label="Left configuration time"
                style={{ width: '100%', maxWidth: '100%' }}
                value={leftHistory === undefined ? 'CURRENT' : String(leftHistory)}
                onChange={e => {
                  setLeftHistory(e.target.value === 'CURRENT' ? undefined : Number(e.target.value))
                  setStagedKeys([])
                }}
              >
                <option value="CURRENT">Current ({leftFound.device.state === 'COMMISSIONED' ? 'Online / Live' : 'Configured'})</option>
                {leftFound.device.history.map(h => (
                  <option key={h.id} value={h.id}>
                    #{h.id} · {new Date(h.time).toLocaleTimeString()} · {h.type} ({h.block}.{h.parameter})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 11.5, marginBottom: 4 }}>
              Source (Right): {rightFound.device.tag} ({rightFound.device.state})
            </div>
            <label style={{ fontSize: 11, display: 'block' }}>
              Time:{' '}
              <select
                aria-label="Right configuration time"
                style={{ width: '100%', maxWidth: '100%' }}
                value={rightHistory === undefined ? 'CURRENT' : String(rightHistory)}
                onChange={e => {
                  setRightHistory(e.target.value === 'CURRENT' ? undefined : Number(e.target.value))
                  setStagedKeys([])
                }}
              >
                <option value="CURRENT">Current ({rightFound.device.state === 'COMMISSIONED' ? 'Online / Live' : 'Configured'})</option>
                {rightFound.device.history.map(h => (
                  <option key={h.id} value={h.id}>
                    #{h.id} · {new Date(h.time).toLocaleTimeString()} · {h.type} ({h.block}.{h.parameter})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '155px 1fr', gap: 10, marginTop: 6 }}>
          {/* Left Block Tree (Slide 13-38) */}
          <div style={{ background: '#ffffff', border: '1px inset #94a3b8', padding: 4, fontSize: 11 }}>
            <div style={{ fontWeight: 700, padding: '2px 4px', borderBottom: '1px solid #e2e8f0', marginBottom: 3 }}>
              {leftFound.device.tag} Blocks
            </div>
            {allScopes.map(s => {
              const hasDiff = list.some(d => d.scope === s.key)
              const hasStaged = list.some(d => d.scope === s.key && stagedKeys.includes(keyOf(d)))
              return (
                <div
                  key={s.key}
                  role="button"
                  tabIndex={0}
                  onClick={() => setTab(s.key)}
                  style={{
                    padding: '3px 6px',
                    cursor: 'pointer',
                    marginBottom: 2,
                    fontWeight: tab === s.key ? 700 : 500,
                    border: tab === s.key ? '1px solid #1e3a8a' : '1px solid transparent',
                    background: hasStaged ? '#fef08a' : hasDiff ? '#bbf7d0' : tab === s.key ? '#e2e8f0' : 'transparent',
                    color: '#0f172a'
                  }}
                >
                  {s.label}
                </div>
              )
            })}
          </div>

          {/* Right Tabbed Parameter Differences & Transfer Controls */}
          <div>
            <div className="dvd-tabs" role="tablist">
              {allScopes.map(s => {
                const hasDiff = list.some(d => d.scope === s.key)
                const hasStaged = list.some(d => d.scope === s.key && stagedKeys.includes(keyOf(d)))
                return (
                  <button
                    key={s.key}
                    role="tab"
                    aria-selected={s.key === tab}
                    className={(s.key === tab ? 'on ' : '') + (hasDiff ? 'fb-diff-tab' : '')}
                    style={{
                      background: hasStaged ? '#fef08a' : hasDiff ? '#bbf7d0' : undefined,
                      color: hasStaged || hasDiff ? '#0f172a' : undefined,
                      fontWeight: hasStaged || hasDiff ? 700 : undefined
                    }}
                    onClick={() => setTab(s.key)}
                  >
                    {s.label}
                  </button>
                )
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '6px 0', fontSize: 11, flexWrap: 'wrap', gap: 6 }}>
              <span>
                {list.length
                  ? `${list.length} difference(s) total · green = differs · yellow = staged to transfer (${stagedKeys.length})`
                  : 'No differences between the selected configurations.'}
              </span>
              {canTransfer && list.length > 0 && (
                <span style={{ display: 'inline-flex', gap: 4 }}>
                  <button
                    type="button"
                    className="tbtn sm"
                    aria-label="Transfer all differences on tab"
                    disabled={shown.length === 0}
                    onClick={() => stageScope(tab)}
                  >
                    Transfer multiple: ◄◄ (Tab)
                  </button>
                  <button
                    type="button"
                    className="tbtn sm"
                    aria-label="Transfer all differences across blocks"
                    onClick={stageAll}
                  >
                    ◄◄ All Blocks
                  </button>
                  {stagedKeys.length > 0 && (
                    <button type="button" className="tbtn sm" onClick={() => setStagedKeys([])}>
                      Clear
                    </button>
                  )}
                </span>
              )}
            </div>

            <table className="fb-limits" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Parameter</th>
                  <th>{leftFound.device.tag} {leftHistory === undefined ? '(Current)' : `(#${leftHistory})`}</th>
                  <th style={{ width: 54, textAlign: 'center' }}>Transfer</th>
                  <th>{rightFound.device.tag} {rightHistory === undefined ? '(Current)' : `(#${rightHistory})`}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(d => {
                  const k = keyOf(d)
                  const isStaged = stagedKeys.includes(k)
                  return (
                    <tr key={k} style={{ background: isStaged ? '#fef9c3' : '#f0fdf4' }}>
                      <td style={{ fontWeight: 700 }}>{d.parameter}</td>
                      <td className="fb-diff" style={{ background: isStaged ? '#fef08a' : undefined, fontWeight: isStaged ? 700 : undefined }}>
                        {isStaged ? `${d.left} ← ${d.right}` : d.left}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className="tbtn sm"
                          aria-label={`Transfer ${k}`}
                          disabled={!canTransfer}
                          title={canTransfer ? `Copy ${d.right} into ${leftFound.device.tag} ${d.parameter}` : 'Historical snapshots are read-only; set Left Time to Current to transfer'}
                          onClick={() => toggleStage(k)}
                        >
                          ◄
                        </button>
                      </td>
                      <td className="fb-diff">{d.right}</td>
                    </tr>
                  )
                })}
                {!shown.length && (
                  <tr>
                    <td colSpan={4}>No differences on this block tab.</td>
                  </tr>
                )}
              </tbody>
            </table>

            {canTransfer && (
              <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 6, alignItems: 'center', marginTop: 8 }}>
                <span style={{ fontSize: 11.5 }}>Reason for transfer:</span>
                <input
                  aria-label="Reason for transfer"
                  value={reason}
                  onChange={e => { setReason(e.target.value); setError(null) }}
                  placeholder={leftFound.device.state === 'COMMISSIONED' ? 'Required for commissioned device Audit Trail' : 'Optional for placeholder'}
                />
              </div>
            )}
          </div>
        </div>

        {notice && <p role="status" style={{ color: '#15803d', fontWeight: 700, margin: '6px 0 0', fontSize: 11.5 }}>{notice}</p>}
        <Err error={cmpErr ?? error} />
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" disabled={!canTransfer || stagedKeys.length === 0} onClick={() => performTransfer(false)}>
          Apply
        </button>
        <button className="tbtn sm" onClick={() => (stagedKeys.length > 0 ? performTransfer(true) : onClose())}>
          OK
        </button>
        <button className="tbtn sm" onClick={onClose}>
          Close
        </button>
      </div>
    </SimulatorDialog>
  )
}

/** Double-clicking an audit trail event (p10-45): a read-only Configuration Change Detail. */
function AuditDetailDialog({ device: tag, entry, onClose }: { device: string; entry: number; onClose: () => void }): JSX.Element | null {
  const found = findFfDevice(useStore(s => s.hardware), tag)
  const h = found?.device.history.find(x => x.id === entry)
  if (!found || !h) return null
  return <SimulatorDialog className="module-download-dialog dvd" label="Configuration Change Detail" onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      <p>Date/Time of Event: {new Date(h.time).toLocaleString()}</p><p>User: {h.user}</p><p>Tag: {tag}</p><p>Event Type: {h.type}</p>
      <p>Block: {h.block} · Parameter: {h.parameter}</p><p>As Found: {h.oldValue} · As Left: {h.newValue}</p><p>Reason: {h.reason || '(none)'}</p><p>Method: {h.method || '(none)'}</p>
      <p className="exp-hint">This dialog box cannot be edited.</p>
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={onClose}>Close</button></div>
  </SimulatorDialog>
}

export function FieldbusDialogHost(): JSX.Element | null {
  const dlg = useFbUi(s => s.dlg)
  const close = useFbUi(s => s.close)
  if (!dlg) return null
  switch (dlg.t) {
    case 'newCard': return <NewCardDialog key={dlg.controller} controller={dlg.controller} onClose={close} />
    case 'port': return <PortDialog key={`${dlg.cardId}/${dlg.port}`} cardId={dlg.cardId} port={dlg.port} tab={dlg.tab} onClose={close} />
    case 'download': return <DownloadDialog key={dlg.cardId} cardId={dlg.cardId} onClose={close} />
    case 'alarm': return <AlarmDialog key={`${dlg.device}/${dlg.kind}`} cardId={dlg.cardId} device={dlg.device} kind={dlg.kind} onClose={close} />
    case 'alarms': return <AlarmsDialog key={dlg.device} cardId={dlg.cardId} device={dlg.device} onClose={close} />
    case 'device': return <DeviceDialog key={dlg.device} cardId={dlg.cardId} device={dlg.device} onClose={close} />
    case 'commission': return <CommissionDialog key={dlg.deviceId} cardId={dlg.cardId} port={dlg.port} deviceId={dlg.deviceId} onClose={close} />
    case 'compare': return <CompareDialog key={dlg.device} cardId={dlg.cardId} device={dlg.device} onClose={close} />
    case 'auditDetail': return <AuditDetailDialog key={`${dlg.device}/${dlg.entry}`} device={dlg.device} entry={dlg.entry} onClose={close} />
  }
}

// --- the tree rows under I/O ---------------------------------------------------------

type MenuState = { x: number; y: number; label: string; items: { label: string; onClick?: () => void; disabled?: string; separator?: boolean; danger?: boolean }[] } | null
const sep = { label: '', separator: true }
const stateText = (d: FfDevice): string => d.state.charAt(0) + d.state.slice(1).toLowerCase()

/** H1 cards of one controller as Explorer rows: C05 > P01 > devices > Fieldbus Device Alarms. */
export function FieldbusTreeRows({ controller, depth, selection, onSelect }: { controller: string; depth: number; selection: LibrarySelection | null; onSelect: (s: LibrarySelection) => void }): JSX.Element {
  const cards = useCards().filter(c => c.controllerTag === controller).sort((a, b) => a.slot - b.slot)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [menu, setMenu] = useState<MenuState>(null)
  const toggle = (k: string): void => setOpen(o => ({ ...o, [k]: !o[k] }))
  const isSel = (id: string): boolean => selection?.kind === 'fieldbus' && selection.id === id
  const pick = (id: string, label: string): void => onSelect({ kind: 'fieldbus', id, label })
  const show = (e: React.MouseEvent, label: string, items: NonNullable<MenuState>['items']): void => setMenu({ x: e.clientX, y: e.clientY, label, items })
  const tri = <span className="tv-pending" title="Download required">▲</span>
  const ui = useFbUi.getState()
  return <>
    {cards.map(card => {
      const cardLabel = card.redundant ? `${slotLabel(card.slot)}/${slotLabel(card.partnerSlot ?? card.slot + 1)}` : slotLabel(card.slot)
      return <TreeRow key={card.id} depth={depth} open={!!open[card.id]} onToggle={() => toggle(card.id)} icon={<DvIcon kind="item" />} selected={isSel(`card:${card.id}`)}
        pending={card.downloaded ? undefined : tri} label={<span>{cardLabel}</span>} sub={`Series 2 H1 Fieldbus card${card.redundant ? ' (redundant)' : ''}${card.downloaded ? '' : ' · not downloaded'}`}
        dataAttr={{ 'data-fb-card': card.id }} onClick={() => pick(`card:${card.id}`, cardLabel)}
        onContextMenu={e => { pick(`card:${card.id}`, cardLabel); show(e, cardLabel, [
          { label: 'Explore', onClick: () => toggle(card.id) },
          { label: 'Download ▸ Card...', onClick: () => ui.open({ t: 'download', cardId: card.id }) },
          sep,
          { label: 'Delete', danger: true, onClick: () => { const err = act.removeH1Card(card.id); if (err) window.alert(err) } },
          sep,
          { label: "What's this?", onClick: () => window.alert('H1 Fieldbus Interface card: its two ports P01 and P02 are the segments. Right-click a port and choose Properties to enable it and see its macrocycle.') },
          { label: 'Properties', disabled: 'The card has no properties of its own; configure the ports with Pn > Properties' }]) }}>
        {H1_PORT_IDS.map(portId => {
          const port = card.ports[portId]
          const key = `${card.id}/${portId}`
          const devices = Object.values(port.devices)
          const decom = act.ffInventory(card, portId).filter(r => !r.tag && r.deviceId)
          return <TreeRow key={portId} depth={depth + 1} open={!!open[key]} onToggle={() => toggle(key)} icon={<DvIcon kind="item" />} selected={isSel(`port:${key}`)}
            label={<span>{portId}</span>} sub={`Fieldbus Port · ${port.enabled ? 'enabled' : 'disabled'}${port.description ? ` · ${port.description}` : ''}`}
            dataAttr={{ 'data-fb-port': key }} onClick={() => pick(`port:${key}`, portId)}
            onDoubleClick={() => ui.open({ t: 'port', cardId: card.id, port: portId })}
            onContextMenu={e => { pick(`port:${key}`, portId); show(e, portId, [
              { label: 'Explore', onClick: () => toggle(key) },
              { label: 'Rescan Port (Auto-Sense Devices)', disabled: 'Use Diagnostics: select the port and right-click Rescan Port' },
              sep,
              { label: "What's this?", onClick: () => window.alert('Fieldbus port — one H1 segment. Properties > General enables the port and shows the macrocycle; Advanced shows the resource limits.') },
              { label: 'Properties', onClick: () => ui.open({ t: 'port', cardId: card.id, port: portId }) }]) }}>
            <TreeRow depth={depth + 2} open={!!open[`${key}:decom`]} onToggle={decom.length ? () => toggle(`${key}:decom`) : undefined} icon={<DvIcon kind="decom" />}
              selected={isSel(`decom:${key}`)} label={<span>Decommissioned Fieldbus Devices</span>} dataAttr={{ 'data-h1-decom': key }} onClick={() => pick(`decom:${key}`, 'Decommissioned Fieldbus Devices')}>
              {decom.map(r => <TreeRow key={r.deviceId} depth={depth + 3} icon={<DvIcon kind="item" />} label={<span>{r.deviceId}</span>} sub={`${r.model} · address ${r.address} · ${r.state}`}
                dataAttr={{ 'data-h1-decom-device': r.deviceId }}
                onContextMenu={e => show(e, r.deviceId, [{ label: 'Commission...', disabled: r.integrity === 'Good' ? undefined : 'The device is not communicating', onClick: () => ui.open({ t: 'commission', cardId: card.id, port: portId, deviceId: r.deviceId }) }])} />)}
            </TreeRow>
            {devices.map(device => {
              const dkey = `${key}/${device.tag}`
              return <TreeRow key={device.tag} depth={depth + 2} open={!!open[dkey]} onToggle={() => toggle(dkey)} icon={<DvIcon kind="item" />} selected={isSel(`device:${device.tag}`)}
                label={<span>{device.tag}</span>} sub={`${catalogEntry(device.catalogId)?.model ?? 'Fieldbus device'} · ${stateText(device)} · address ${device.address}`}
                dataAttr={{ 'data-h1-device': device.tag }} onClick={() => pick(`device:${device.tag}`, device.tag)}
                onDoubleClick={() => ui.open({ t: 'device', cardId: card.id, device: device.tag })}
                onContextMenu={e => { pick(`device:${device.tag}`, device.tag); show(e, device.tag, [
                  { label: 'Explore', onClick: () => toggle(dkey) },
                  { label: 'Open Faceplate (FFDEV_FP)', onClick: () => useUi.getState().openFaceplate(device.tag) },
                  { label: 'Compare...', onClick: () => ui.open({ t: 'compare', cardId: card.id, device: device.tag }) },
                  { label: 'Audit Trail', onClick: () => pick(`audit:${device.tag}`, `Audit Trail - By Device: ${device.tag}`) },
                  sep,
                  { label: 'Properties', onClick: () => ui.open({ t: 'device', cardId: card.id, device: device.tag }) }]) }}>
                {device.blocks.map(b => <TreeRow key={b.tag} depth={depth + 3} icon={<DvIcon kind="item" />} label={<span>{b.tag}</span>} sub={`${b.type} block · ${b.mode}`} />)}
                <TreeRow depth={depth + 3} icon={<DvIcon kind="item" />} selected={isSel(`alarms:${device.tag}`)} label={<span>Fieldbus Device Alarms</span>}
                  dataAttr={{ 'data-h1-alarms': device.tag }} onClick={() => pick(`alarms:${device.tag}`, 'Fieldbus Device Alarms')}
                  onDoubleClick={() => pick(`alarms:${device.tag}`, 'Fieldbus Device Alarms')}
                  onContextMenu={e => { pick(`alarms:${device.tag}`, 'Fieldbus Device Alarms'); show(e, 'Fieldbus Device Alarms', [
                    { label: 'Explore', onClick: () => pick(`alarms:${device.tag}`, 'Fieldbus Device Alarms') },
                    sep,
                    { label: 'Properties', onClick: () => ui.open({ t: 'alarms', cardId: card.id, device: device.tag }) }]) }} />
              </TreeRow>
            })}
          </TreeRow>
        })}
      </TreeRow>
    })}
    {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
  </>
}

// --- the Contents pane -----------------------------------------------------------------

export function FieldbusDetail({ id }: { id: string }): JSX.Element {
  const hardware = useStore(s => s.hardware)
  const [menu, setMenu] = useState<MenuState>(null)
  const ui = useFbUi.getState()
  const [kind, ...rest] = id.split(':')
  const arg = rest.join(':')
  const wrap = (body: JSX.Element): JSX.Element => <div className="dvx-contents" data-fieldbus-contents={id}>{body}{menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}</div>
  if (kind === 'alarms') {
    const found = findFfDevice(hardware, arg)
    if (!found) return <div className="exp-empty">Device not found.</div>
    return wrap(<table className="dvx-details" role="grid" aria-label="Fieldbus Device Alarms"><thead><tr><th>Name</th><th>Type</th><th>Enabled</th><th>Priority</th></tr></thead><tbody>
      {ALARM_ORDER.map(k => { const s = found.device.alarms.settings[k]
        return <tr key={k} data-device-alarm={ALARM_NAME[k]} onDoubleClick={() => ui.open({ t: 'alarm', cardId: found.card.id, device: arg, kind: k })}
          onContextMenu={e => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, label: ALARM_NAME[k], items: [{ label: 'Properties', onClick: () => ui.open({ t: 'alarm', cardId: found.card.id, device: arg, kind: k }) }] }) }}>
          <td><span className="dvx-name"><DvIcon kind="item" /><span>{ALARM_NAME[k]}</span></span></td><td>Fieldbus Device Alarm</td><td>{s.enabled ? 'Yes' : 'No'}</td><td>{priorityName(s.rank)}</td></tr> })}
    </tbody></table>)
  }
  if (kind === 'card') {
    const card = hardware.h1Cards?.[arg]
    if (!card) return <div className="exp-empty">Card not found.</div>
    return wrap(<table className="dvx-details" role="grid"><thead><tr><th>Name</th><th>Type</th><th>State</th></tr></thead><tbody>
      {H1_PORT_IDS.map(p => <tr key={p} onDoubleClick={() => ui.open({ t: 'port', cardId: card.id, port: p })}><td><span className="dvx-name"><DvIcon kind="item" /><span>{p}</span></span></td><td>Fieldbus Port</td><td>{card.ports[p].enabled ? 'Enabled' : 'Disabled'}</td></tr>)}
    </tbody></table>)
  }
  if (kind === 'port') {
    const [cardId, portId] = [arg.slice(0, arg.lastIndexOf('/')), arg.slice(arg.lastIndexOf('/') + 1) as H1PortId]
    const card = hardware.h1Cards?.[cardId]
    if (!card) return <div className="exp-empty">Port not found.</div>
    return wrap(<table className="dvx-details" role="grid"><thead><tr><th>Name</th><th>Type</th><th>State</th></tr></thead><tbody>
      {Object.values(card.ports[portId].devices).map(d => <tr key={d.tag}><td><span className="dvx-name"><DvIcon kind="item" /><span>{d.tag}</span></span></td><td>{catalogEntry(d.catalogId)?.model}</td><td>{stateText(d)}</td></tr>)}
      {!Object.keys(card.ports[portId].devices).length && <tr><td colSpan={3} className="dvx-empty">No fieldbus devices are commissioned on {portId}. Decommissioned Fieldbus Devices lists the devices found on the segment.</td></tr>}
    </tbody></table>)
  }
  if (kind === 'decom') {
    const [cardId, portId] = [arg.slice(0, arg.lastIndexOf('/')), arg.slice(arg.lastIndexOf('/') + 1) as H1PortId]
    const card = hardware.h1Cards?.[cardId]
    if (!card) return <div className="exp-empty">Port not found.</div>
    const rows = act.ffInventory(card, portId).filter(r => !r.tag && r.deviceId)
    return wrap(<table className="dvx-details" role="grid"><thead><tr><th>Name</th><th>State</th><th>Node address</th></tr></thead><tbody>
      {rows.map(r => <tr key={r.deviceId} onContextMenu={e => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, label: r.deviceId, items: [{ label: 'Commission...', onClick: () => ui.open({ t: 'commission', cardId, port: portId, deviceId: r.deviceId }) }] }) }}>
        <td><span className="dvx-name"><DvIcon kind="item" /><span>{r.deviceId}</span></span></td><td>{r.state}</td><td>{r.address}</td></tr>)}
      {!rows.length && <tr><td colSpan={3} className="dvx-empty">No decommissioned fieldbus devices found on {portId}. Download the card and rescan the port in Diagnostics.</td></tr>}
    </tbody></table>)
  }
  if (kind === 'device') {
    const found = findFfDevice(hardware, arg)
    if (!found) return <div className="exp-empty">Device not found.</div>
    return wrap(<table className="dvx-details" role="grid"><thead><tr><th>Name</th><th>Type</th></tr></thead><tbody>
      {found.device.blocks.map(b => <tr key={b.tag}><td><span className="dvx-name"><DvIcon kind="item" /><span>{b.tag}</span></span></td><td>{b.type} block ({b.mode})</td></tr>)}
      <tr><td><span className="dvx-name"><DvIcon kind="item" /><span>Fieldbus Device Alarms</span></span></td><td>Fieldbus Device Alarms</td></tr>
    </tbody></table>)
  }
  if (kind === 'audit') {
    const found = findFfDevice(hardware, arg)
    if (!found) return <div className="exp-empty">Device not found.</div>
    return wrap(<table className="dvx-details" role="grid" aria-label="Audit Trail"><thead><tr><th>Date</th><th>Time</th><th>User</th><th>Event Type</th><th>Reason</th></tr></thead><tbody>
      {[...found.device.history].reverse().map(h => <tr key={h.id} data-audit-event={h.id} onDoubleClick={() => ui.open({ t: 'auditDetail', device: arg, entry: h.id })}>
        <td>{new Date(h.time).toLocaleDateString()}</td><td>{new Date(h.time).toLocaleTimeString()}</td><td>{h.user}</td><td>{h.type === 'CONFIG' ? 'Configuration Change' : h.type}</td><td>{h.reason || h.method || `${h.block} ${h.parameter}`}</td></tr>)}
      {!found.device.history.length && <tr><td colSpan={5} className="dvx-empty">No events are recorded for {arg} yet. Changes to the resource or transducer block (mode, write lock, calibration) and the commissioning are recorded; a reason is required once the device is commissioned.</td></tr>}
    </tbody></table>)
  }
  if (kind === 'dd') {
    const manufacturer = arg
    const entries = FF_CATALOG.filter(e => !manufacturer || manufacturer === 'ALL' || e.manufacturer === manufacturer)
    return wrap(<table className="dvx-details" role="grid"><thead><tr><th>Name</th><th>Type</th><th>Revisions</th></tr></thead><tbody>
      {manufacturer === 'ALL' || !manufacturer
        ? [...new Set(FF_CATALOG.map(e => e.manufacturer)), 'Unknown Manufacturer'].map(m => <tr key={m}><td><span className="dvx-name"><DvIcon kind="folder" /><span>{m}</span></span></td><td>Manufacturer</td><td /></tr>)
        : entries.map(e => <tr key={e.id}><td><span className="dvx-name"><DvIcon kind="item" /><span>{e.model}</span></span></td><td>Fieldbus device ({e.deviceType.toLowerCase()})</td><td>{e.revisions.map(r => `Rev ${r} / DD ${e.ddRevisions[Math.min(e.ddRevisions.length - 1, r - 1)]}`).join(', ')}</td></tr>)}
      {manufacturer === 'Unknown Manufacturer' && <tr><td colSpan={3} className="dvx-empty">Unknown Manufacturer is provided for the import of fieldbus devices that are not in the list of tested manufacturers.</td></tr>}
    </tbody></table>)
  }
  return <div className="exp-empty">Nothing to show.</div>
}

/** Library > Device Definitions (p12-6): Fieldbus Devices appears once the Fieldbus system preference is enabled. */
export function DeviceDefinitionRows({ depth, selection, onSelect }: { depth: number; selection: LibrarySelection | null; onSelect: (s: LibrarySelection) => void }): JSX.Element {
  const fieldbus = useSystem(s => s.features.fieldbus)
  const [open, setOpen] = useState<Record<string, boolean>>({ defs: true })
  const toggle = (k: string): void => setOpen(o => ({ ...o, [k]: !o[k] }))
  const isSel = (id: string): boolean => selection?.kind === 'fieldbus' && selection.id === id
  const manufacturers = [...new Set(FF_CATALOG.map(e => e.manufacturer)), 'Unknown Manufacturer']
  return <TreeRow depth={depth} open={!!open.defs} onToggle={() => toggle('defs')} icon={<DvIcon kind="folder" />} label={<span>Device Definitions</span>} dataAttr={{ 'data-device-definitions': '' }}>
    {fieldbus && <TreeRow depth={depth + 1} open={!!open.fb} onToggle={() => toggle('fb')} icon={<DvIcon kind="folder" />} selected={isSel('dd:ALL')} label={<span>Fieldbus Devices</span>}
      dataAttr={{ 'data-fieldbus-devices': '' }} onClick={() => onSelect({ kind: 'fieldbus', id: 'dd:ALL', label: 'Fieldbus Devices' })}>
      {manufacturers.map(m => <TreeRow key={m} depth={depth + 2} icon={<DvIcon kind="folder" />} selected={isSel(`dd:${m}`)} label={<span>{m}</span>}
        onClick={() => onSelect({ kind: 'fieldbus', id: `dd:${m}`, label: m })} />)}
    </TreeRow>}
    <TreeRow depth={depth + 1} icon={<DvIcon kind="folder" />} label={<span>HART Devices</span>} sub="HART device definitions are not modeled" />
  </TreeRow>
}
