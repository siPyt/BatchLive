import { create } from 'zustand'
import { useStore } from './store'
import { controllerIsDown } from './hardware'
import { requireUnlockedKey } from './security'

// Local input register mappings. Each downloaded dataset uses the DATASET/R1..R100
// addressing seen by AI blocks. There is no network driver or physical PLC connection.
interface Mapping { controller: string; plc: string }
interface Input { value: number; stale: boolean }
interface VirtualIo {
  configured: Record<string, Mapping>
  deployed: Record<string, Mapping>
  inputs: Record<string, Input>
  map: (controller: string, dst: string, plc: string) => string | null
  remove: (dst: string) => void
  download: (controller: string) => string | null
  write: (plc: string, value: number, stale: boolean) => string | null
}

export const useVirtualIo = create<VirtualIo>((set, get) => ({
  configured: {}, deployed: {}, inputs: {},
  map: (controller, raw, input) => {
    if (!requireUnlockedKey('CAN_CONFIGURE', 'Configure virtual I/O')) return 'Requires the Can Configure key'
    if (!useStore.getState().hardware.controllers[controller]) return 'Choose a project controller'
    const dst = raw.trim().toUpperCase()
    const plc = input.trim().toUpperCase()
    if (!/^[A-Z][A-Z0-9_-]{0,31}\/R(?:[1-9]\d?|100)$/.test(dst)) return 'Enter a dataset tag and register from R1 to R100'
    if (!/^[A-Z_][A-Z0-9_.:]{0,62}(?:\[\d+\])?$/.test(plc)) return 'Enter a PLC tag, optionally followed by an array index'
    const { configured, deployed } = get()
    if ([...Object.entries(configured), ...Object.entries(deployed)].some(([key, m]) =>
      key.split('/')[0] === dst.split('/')[0] && m.controller !== controller)) return 'Dataset belongs to another controller'
    set({ configured: { ...configured, [dst]: { controller, plc } } })
    useStore.getState().logEvent('CONFIGURE', dst, 'Virtual input mapped to ' + plc)
    return null
  },
  remove: dst => {
    if (!requireUnlockedKey('CAN_CONFIGURE', 'Configure virtual I/O')) return
    const configured = { ...get().configured }
    delete configured[dst]
    set({ configured })
  },
  download: controller => {
    if (!requireUnlockedKey('CAN_DOWNLOAD', 'Download virtual I/O')) return 'Requires the Can Download key'
    const c = useStore.getState().hardware.controllers[controller]
    if (!c || controllerIsDown(c)) return 'Controller is unavailable'
    const { configured, deployed } = get()
    set({ deployed: Object.fromEntries([
      ...Object.entries(deployed).filter(([, m]) => m.controller !== controller),
      ...Object.entries(configured).filter(([, m]) => m.controller === controller)
    ]) })
    useStore.getState().logEvent('CONFIGURE', controller, 'Virtual I/O downloaded')
    return null
  },
  write: (input, value, stale) => {
    if (!requireUnlockedKey('DIAGNOSTIC', 'Simulate virtual I/O')) return 'Requires the Diagnostics key'
    const plc = input.trim().toUpperCase()
    if (!Number.isFinite(value)) return 'Enter a finite value'
    const { configured, deployed, inputs } = get()
    if (![...Object.values(configured), ...Object.values(deployed)].some(m => m.plc === plc)) return 'Map this PLC tag first'
    set({ inputs: { ...inputs, [plc]: { value, stale } } })
    useStore.getState().logEvent('DIAGNOSTIC', plc, 'Simulated input ' + value + (stale ? ' (stale)' : ''))
    return null
  }
}))

export function readVirtualInput(path: string): { value: number; bad: boolean } | null {
  const { deployed, inputs } = useVirtualIo.getState()
  const mapping = deployed[path.trim().toUpperCase()]
  if (!mapping) return null
  const input = inputs[mapping.plc]
  const c = useStore.getState().hardware.controllers[mapping.controller]
  return { value: input?.value ?? 0, bad: !input || input.stale || !c || controllerIsDown(c) }
}
