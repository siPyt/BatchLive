import { useState } from 'react'
import { useStore } from '../engine/store'
import { useVirtualIo, readVirtualInput } from '../engine/virtualIo'

export function VirtualIoPanel(): JSX.Element {
  const controllers = useStore(s => s.hardware.controllers)
  const io = useVirtualIo()
  const [controller, select] = useState(Object.keys(controllers)[0] ?? '')
  const [dst, setDst] = useState('')
  const [plc, setPlc] = useState('')
  const [value, setValue] = useState('0')
  const [stale, setStale] = useState(false)
  const [error, report] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const keys = [...new Set([...Object.keys(io.configured), ...Object.keys(io.deployed)])].sort()
  return <div style={{ padding: 12, overflow: 'auto' }}>
    <h3>Virtual I/O · PLC input mappings</h3>
    <p>Map a local PLC tag and write a simulated value. Download the mapping, then select the dataset register in an AI block’s IO_IN field.</p>
    <div className="dvx-actions" style={{ flexWrap: 'wrap' }}>
      <select aria-label="Virtual I/O controller" value={controller} onChange={e => select(e.target.value)}>
        {Object.keys(controllers).map(tag => <option key={tag}>{tag}</option>)}
      </select>
      <label>Dataset register <input value={dst} placeholder="FEED/R1" onChange={e => setDst(e.target.value.toUpperCase())} /></label>
      <label>PLC tag <input value={plc} placeholder="LEVEL[0]" onChange={e => setPlc(e.target.value.toUpperCase())} /></label>
      <button className="tbtn sm" onClick={() => report(io.map(controller, dst, plc))}>Apply mapping</button>
      <button className="tbtn sm" onClick={() => report(io.download(controller))}>Download to controller</button>
    </div>
    <div className="dvx-actions" style={{ flexWrap: 'wrap' }}>
      <label>Input value <input type="number" value={value} onChange={e => setValue(e.target.value)} /></label>
      <label><input type="checkbox" checked={stale} onChange={e => setStale(e.target.checked)} />Stale</label>
      <button className="tbtn sm" onClick={() => report(io.write(plc, parseFloat(value), stale))}>Write simulated input</button>
      <input type="search" placeholder="Find PLC tag or register" value={search} onChange={e => setSearch(e.target.value.toUpperCase())} />
    </div>
    {error && <p role="alert">{error}</p>}
    <table className="dvx-details"><thead><tr><th>Register</th><th>Controller</th><th>Configured</th><th>Downloaded</th><th>Value</th><th>Quality</th><th /></tr></thead>
      <tbody>{keys.map(key => {
        const cfg = io.configured[key]
        const dep = io.deployed[key]
        const row = cfg ?? dep
        if (![key, cfg?.plc, dep?.plc].some(v => v?.includes(search))) return null
        const live = readVirtualInput(key)
        return <tr key={key}><td><button className="tbtn sm" onClick={() => {
          select(row.controller)
          setDst(key)
          setPlc(row.plc)
          setValue(String(io.inputs[row.plc]?.value ?? 0))
          setStale(!!io.inputs[row.plc]?.stale)
        }}>{key}</button></td><td>{row.controller}</td><td>{cfg?.plc ?? 'Removed'}</td><td>{dep?.plc ?? 'Pending'}</td>
          <td>{live?.value}</td><td>{!live ? 'Not downloaded' : live.bad ? 'Bad' : 'Good'}</td>
          <td><button className="tbtn sm" disabled={!cfg} onClick={() => io.remove(key)}>Remove</button></td></tr>
      })}</tbody>
    </table>
  </div>
}
