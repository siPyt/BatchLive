import { useVirtualIo } from './virtualIo'
import { useStore, projectHooks, restoreSimulationBaseline } from './store'
import { requireUnlockedKey } from './security'
import { useLibrary, batchNamedSets } from './libraryStore'
import { useEm } from './emStore'
import { useBatch } from './batchStore'
import { useExecutive } from './executive'
import { useCampaigns } from './campaignManager'
import { useHistorian } from './batchHistorian'
import { useVc } from './versionControl'
import { usePictures } from './pictureStore'
import { useFlowColors } from './flowColorStore'
import { useBatchUi } from '../ui/batchUi'
import { useExecUi } from '../ui/executiveUi'
import { useUi } from '../ui/uiStore'

const sections = ['plant', 'library', 'equipment', 'batch', 'executive', 'campaigns', 'historian', 'versions', 'pictures', 'colors', 'virtualIo'] as const
type Section = typeof sections[number]
interface ProjectStore {
  getInitialState: () => object
  getState: () => object
  setState: (patch: object) => void
}

const stores: Record<Section, ProjectStore> = {
  plant: useStore, library: useLibrary, equipment: useEm, batch: useBatch,
  executive: useExecutive, campaigns: useCampaigns, historian: useHistorian,
  versions: useVc, pictures: usePictures, colors: useFlowColors, virtualIo: useVirtualIo
}

type SavedProject = {
  format: 'BatchLive/1'
  savedAt: string
  data: Record<Section, Record<string, unknown>>
}

function closeEditors(): void {
  useBatchUi.setState(useBatchUi.getInitialState(), true)
  useExecUi.setState(useExecUi.getInitialState(), true)
  useUi.getState().resetToOverview()
}

function installDeviceSets(): void {
  const { namedSets, hardware } = useStore.getState()
  const defaults = batchNamedSets()
  const deployed = { ...namedSets.deployed }
  for (const target of ['WORKSTATION', ...Object.keys(hardware.controllers).map(tag => 'CONTROLLER:' + tag)]) {
    deployed[target] = { ...defaults, ...deployed[target] }
  }
  useStore.setState({ namedSets: { configured: { ...defaults, ...namedSets.configured }, deployed } })
}

export function initializeSandbox(): void {
  projectHooks.inCascade = tag => useBatch.getState().dc[tag]?.mode === 'CAS'
  projectHooks.newProject = () => {
    useLibrary.getState().resetLibrary()
    useVirtualIo.setState(useVirtualIo.getInitialState())
    usePictures.setState(usePictures.getInitialState())
    useFlowColors.setState(useFlowColors.getInitialState())
    installDeviceSets()
    closeEditors()
  }
  installDeviceSets()
}

function checkAccess(): void {
  if (!requireUnlockedKey('CAN_CONFIGURE', 'Save or restore project')) throw Error('Requires the Can Configure key')
  if (useStore.getState().signaturePending.length) throw Error('Complete or cancel pending signatures first.')
}

// Keep accounts, session permissions, navigation and course progress out of the local checkpoint.
export function captureProject(): SavedProject {
  checkAccess()
  const data = {} as SavedProject['data']
  for (const section of sections) {
    data[section] = Object.fromEntries(Object.entries(stores[section].getState())
      .filter(([, value]) => typeof value !== 'function'))
  }
  data.plant.trend = []
  return structuredClone({ format: 'BatchLive/1', savedAt: new Date().toISOString(), data })
}

export function restoreProject(saved: SavedProject): void {
  checkAccess()
  const invalid = Error('This saved project is incomplete or incompatible with this build.')
  if (saved?.format !== 'BatchLive/1' || !saved.data) throw invalid
  const data = structuredClone(saved.data)
  // First-generation checkpoints predate the virtual register database.
  data.virtualIo ??= { configured: {}, deployed: {}, inputs: {} }
  // Validate all sections before replacing any data. Never restore actions over the live stores.
  for (const section of sections) {
    const initial = stores[section].getInitialState()
    const values = data[section]
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw invalid
    const keys = Object.entries(initial).filter(([, v]) => typeof v !== 'function').map(([key]) => key)
    if (Object.keys(values).some(key => !keys.includes(key)) || keys.some(key => !Object.hasOwn(values, key))) throw invalid
    for (const [key, value] of Object.entries(initial)) {
      if (typeof value === 'function' || value == null || key === 'photoPlant') continue
      if (typeof values[key] !== typeof value || values[key] == null || Array.isArray(values[key]) !== Array.isArray(value)) throw invalid
    }
  }
  if (!Array.isArray(data.plant.signaturePending) || data.plant.signaturePending.length) throw invalid
  useLibrary.getState().resetLibrary()
  // Restore the clock before the subscribers' state. Loading must not advance a phase or a campaign.
  useStore.setState({ ...data.plant, running: false, rev: useStore.getState().rev + 1 })
  restoreSimulationBaseline(useStore.getState())
  for (const section of sections) {
    if (section === 'plant') continue
    stores[section].setState(data[section])
  }
  closeEditors()
}

function accessProject(slot: 'current' | 'previous', project?: SavedProject): Promise<SavedProject | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('BatchLive.sandbox', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('projects')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('projects', project ? 'readwrite' : 'readonly')
      const store = tx.objectStore('projects')
      // Both writes share one transaction, so a quota error or interruption preserves the last save.
      const result = store.get(slot)
      if (project) result.onsuccess = () => {
        if (result.result) store.put(result.result, 'previous')
        store.put(project, 'current')
      }
      tx.oncomplete = () => resolve(project ?? result.result)
      tx.onabort = () => reject(tx.error ?? Error('Local storage is unavailable.'))
      db.close()
    }
  })
}

export async function projectMenu(action: 'save' | 'restore' | 'previous'): Promise<void> {
  try {
    checkAccess()
    const saved = await accessProject(action === 'previous' ? 'previous' : 'current')
    if (action === 'save') {
      if (saved && !window.confirm('Replace the saved project in this browser?')) return
      await accessProject('current', captureProject())
      window.alert('Project saved in this browser.')
    } else {
      if (!saved) throw Error(action === 'previous' ? 'No previous version is available.' : 'No project has been saved in this browser.')
      if (window.confirm('Replace the current project with the copy saved on ' + new Date(saved.savedAt).toLocaleString() + '?')) {
        restoreProject(saved)
      }
    }
  } catch (error) {
    window.alert(error instanceof Error ? error.message : String(error))
  }
}
