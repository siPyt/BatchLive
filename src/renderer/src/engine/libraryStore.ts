import { readVirtualInput, useVirtualIo } from './virtualIo'
import { create } from 'zustand'
import { useStore } from './store'
import { useSecurity } from './security'
import { controllerIsDown, type Controller } from './hardware'
import { moduleNameError } from './naming'
import type { AlarmLimit, AnalogIndicator, AnyModule } from './types'
import type { NamedSetDefinition } from './namedSets'
import {
  DEFAULT_CATEGORIES, TEMPLATE_DEFINITIONS, BLANK_FBD_TEMPLATE, blankDefinition, cloneDefinition, configurableParams, defaultClassName,
  defaultInstanceName, executeAi, findTemplate, getParam, instanceConfigurable, libraryNameError,
  paramValueError, parseReference, pruneOverrides, resolveInstance, wireError,
  type AiRuntime, type ClassCategory, type ClassInstance, type ControlModuleClass,
  type ModuleDefinition, type ParamValue, type ReferenceReader, type ScaleValue
} from './classLibrary'

import { makeModule } from './plant'

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }
function ok<T>(value: T): Result<T> { return { ok: true, value } }
function fail<T = never>(error: string): Result<T> { return { ok: false, error } }
function withoutKeys<T>(r: Record<string, T>, keys: readonly string[]): Record<string, T> {
  return Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k)))
}
function renameKey<T>(r: Record<string, T>, from: string, to: string): Record<string, T> {
  const out = { ...r }
  if (from in out) { out[to] = out[from]; delete out[from] }
  return out
}

/** Extension points used by the batch configuration (Chapter 4) without a circular import. */
export const libraryHooks = {
  /** Download batch objects assigned to the controller; returns { downloaded, warnings }. */
  controllerDownload: [] as ((controller: string) => { downloaded: string[]; warnings: string[] })[],
  reset: [] as (() => void)[],
  /** Extra objects (equipment modules) that belong to an area and are assigned with it. */
  areaTags: [] as ((area: string) => string[])[],
  /** Assigning a plant area also assigns the unit modules of its process cells. */
  areaAssigned: [] as ((area: string, controller: string) => void)[]
}

export interface DeployedModule { definition: ModuleDefinition; controller: string; at: number; classRevision: number }
export interface DownloadReport {
  target: string
  at: number
  downloaded: string[]
  warnings: string[]
}
export type DownloadState = 'unassigned' | 'not-downloaded' | 'pending' | 'current'

interface LibraryState {
  categories: Record<string, ClassCategory>
  classes: Record<string, ControlModuleClass>
  /** Unsaved Control Studio edits, per class. */
  drafts: Record<string, ModuleDefinition>
  instances: Record<string, ClassInstance>
  /** Module tag → controller (node) it is assigned to. */
  assignments: Record<string, string>
  deployed: Record<string, DeployedModule>
  lastDownload: DownloadReport | null

  resetLibrary: () => void
  newCategory: (parent: string | null) => Result<string>
  renameCategory: (name: string, next: string) => Result<string>
  deleteCategory: (name: string) => Result<string>

  createClassFromTemplate: (template: string, category: string) => Result<string>
  /** Right-click a category > New Control Module Class (Create New, Function Block Diagram). */
  createBlankClass: (category: string, name: string) => Result<string>
  copyClass: (source: string, category: string, next: string) => Result<string>
  renameClass: (name: string, next: string) => Result<string>
  moveClass: (name: string, category: string) => Result<string>
  deleteClass: (name: string) => Result<string>

  draftOf: (name: string) => ModuleDefinition | undefined
  editDraft: (name: string, edit: (d: ModuleDefinition) => string | null | void) => Result<string>
  connect: (name: string, from: string, to: string) => Result<string>
  saveClass: (name: string) => Result<string>
  discardDraft: (name: string) => void

  createInstance: (className: string, area: string) => Result<string>
  renameInstance: (tag: string, next: string) => Result<string>
  deleteInstance: (tag: string) => Result<string>
  setOverride: (tag: string, path: string, value: ParamValue | null) => Result<string>

  assignArea: (area: string, controller: string) => Result<string[]>
  assignModule: (tag: string, controller: string | null) => Result<string>
  downloadController: (controller: string) => Result<DownloadReport>
  downloadModule: (tag: string) => Result<DownloadReport>

  step: (dt: number) => void
}

const key = (s: string): string => s.trim().toUpperCase()
const requireUnlockedLock = (lock: 'CAN_CONFIGURE' | 'CAN_DOWNLOAD', action: string): boolean => {
  const sec = useSecurity.getState()
  if (sec.locked) {
    useSecurity.setState({ lastDenied: `Access Denied — ${action} requires an unlocked workstation` })
    return false
  }
  return sec.requireLock(lock, action)
}
const log = (tag: string, description: string, category: 'CONFIGURE' | 'DIAGNOSTIC' = 'CONFIGURE'): void =>
  useStore.getState().logEvent(category, tag, description)

const defaultCategories = (): Record<string, ClassCategory> => Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c.name, { ...c }]))

function libraryNameTaken(s: Pick<LibraryState, 'categories' | 'classes'>, name: string, except?: string): boolean {
  const k = name.toLowerCase()
  return [...Object.keys(s.categories), ...Object.keys(s.classes)].some(n => n.toLowerCase() === k && n !== except)
}

function tagTaken(s: LibraryState, tag: string, except?: string): boolean {
  const main = useStore.getState()
  const k = tag.toUpperCase()
  return [...Object.keys(main.modules), ...Object.keys(main.sfcs), ...Object.keys(main.equipment)]
    .some(n => n.toUpperCase() === k && n !== except)
}

const unitsOf = (scale: ScaleValue): string => (scale.units === 'no units' ? '' : scale.units)

export function alarmsFor(d: ModuleDefinition): AlarmLimit[] {
  return Object.values(d.alarms).map(a => ({
    type: a.type, label: a.type, priority: a.priority, enabled: a.enabled,
    limit: typeof getParam(d, a.parameter)?.value === 'number' ? getParam(d, a.parameter)!.value as number : undefined
  }))
}

/** Operator-facing configuration of the AI module derived from a (resolved) class definition. */
function moduleView(d: ModuleDefinition): Pick<AnalogIndicator, 'description' | 'unit' | 'pvMin' | 'pvMax' | 'decimals' | 'alarms' | 'primaryDisplay' | 'detailDisplay'> {
  const scale = (d.blocks.AI1?.params.OUT_SCALE.value ?? { hi: 100, lo: 0, units: '%', decimals: 1 }) as ScaleValue
  return {
    description: d.description, unit: unitsOf(scale), pvMin: scale.lo, pvMax: scale.hi, decimals: scale.decimals,
    alarms: alarmsFor(d), primaryDisplay: d.primaryDisplay || undefined, detailDisplay: d.detailDisplay || undefined
  }
}

function controllerUp(c: Controller | undefined): boolean {
  return !!c && !controllerIsDown(c)
}

/** Reads MODULE/PARAM references: project input registers or module values. */
export function makeReader(s: LibraryState): ReferenceReader {
  const main = useStore.getState()
  return path => {
    const input = readVirtualInput(path)
    if (input) return input
    const ref = parseReference(path)
    if (!ref) return null
    const m = main.modules[ref.module]
    if (m?.type === 'AI' && ['PV', 'OUT', 'AI1/PV', 'AI1/OUT'].includes(ref.param)) return { value: m.pv, bad: m.pvBad }
    if (m?.type === 'PID' && ['PV', 'PID1/PV'].includes(ref.param)) return { value: m.pv, bad: !!m.pvBad }
    return null
  }
}

/** Every resolvable reference path (the Browse... list). */
export function browsePaths(): string[] {
  const s = useLibrary.getState()
  const main = useStore.getState()
  return [
    ...Object.keys(useVirtualIo.getState().configured),
    ...Object.values(main.modules).filter(m => m.type === 'PID').map(m => m.tag + '/PID1/PV'),
    ...Object.values(main.modules).filter(m => m.type === 'AI').map(m => `${m.tag}/AI1/PV`)
  ].sort()
}

export function instanceDefinition(tag: string): ModuleDefinition | undefined {
  const s = useLibrary.getState()
  const inst = s.instances[tag]
  const cls = inst && s.classes[inst.className]
  return inst && cls ? resolveInstance(cls, inst) : undefined
}

export function downloadState(s: Pick<LibraryState, 'instances' | 'classes' | 'assignments' | 'deployed'>, tag: string): DownloadState {
  const controller = s.assignments[tag]
  if (!controller) return 'unassigned'
  const inst = s.instances[tag]
  if (!inst) return 'current'
  const dep = s.deployed[tag]
  if (!dep) return 'not-downloaded'
  const cls = s.classes[inst.className]
  if (!cls) return 'pending'
  return dep.controller === controller && JSON.stringify(resolveInstance(cls, inst)) === JSON.stringify(dep.definition) ? 'current' : 'pending'
}

/** Unresolved / unconfigured external references for an instance's resolved definition. */
export function referenceWarnings(tag: string, d: ModuleDefinition, read: ReferenceReader): string[] {
  return Object.entries(d.params).filter(([, def]) => def.type === 'extref').flatMap(([name, def]) => {
    const path = (def.value as string).trim()
    if (!path) return [`${tag}: ${name} external reference path is not configured`]
    return read(path) ? [] : [`${tag}: ${name} references ${path}, which does not exist`]
  })
}

const empty = (): Pick<LibraryState, 'categories' | 'classes' | 'drafts' | 'instances' | 'assignments' | 'deployed' | 'lastDownload'> => ({
  categories: defaultCategories(), classes: {}, drafts: {}, instances: {}, assignments: {}, deployed: {}, lastDownload: null
})

export const useLibrary = create<LibraryState>((set, get) => ({
  ...empty(),

  resetLibrary: () => { set(empty()); libraryHooks.reset.forEach(fn => fn()) },

  newCategory: parent => {
    const s = get()
    if (parent !== null && !s.categories[parent]) return fail(`Category ${parent} does not exist`)
    let name = 'NewCategory'
    for (let n = 1; libraryNameTaken(s, name); n++) name = `NewCategory${n}`
    if (!requireUnlockedLock('CAN_CONFIGURE', `Create library category ${name}`)) return fail('Requires the Can Configure key')
    set({ categories: { ...s.categories, [name]: { name, parent, description: '' } } })
    log(name, 'Control Module Class Category created')
    return ok(name)
  },

  renameCategory: (name, next) => {
    const s = get()
    const to = next.trim()
    if (!s.categories[name]) return fail(`Category ${name} does not exist`)
    if (to === name) return ok(name)
    const error = libraryNameError(to, 'Category') ?? (libraryNameTaken(s, to, name) ? `The name ${to} is already used in the library` : null)
    if (error) return fail(error)
    if (!requireUnlockedLock('CAN_CONFIGURE', `Rename library category ${name}`)) return fail('Requires the Can Configure key')
    const categories = Object.fromEntries(Object.values(s.categories).map(c => {
      const moved = { ...c, parent: c.parent === name ? to : c.parent }
      return c.name === name ? [to, { ...moved, name: to }] : [c.name, moved]
    }))
    const classes = Object.fromEntries(Object.entries(s.classes).map(([k, c]) => [k, c.category === name ? { ...c, category: to } : c]))
    set({ categories, classes })
    log(to, `Control Module Class Category renamed from ${name}`)
    return ok(to)
  },

  deleteCategory: name => {
    const s = get()
    if (!s.categories[name]) return fail(`Category ${name} does not exist`)
    const children = [...Object.values(s.categories).filter(c => c.parent === name).map(c => c.name),
      ...Object.values(s.classes).filter(c => c.category === name).map(c => c.name)]
    if (children.length) return fail(`Category ${name} is not empty (${children.join(', ')}); delete or move its contents first`)
    if (!requireUnlockedLock('CAN_CONFIGURE', `Delete library category ${name}`)) return fail('Requires the Can Configure key')
    const categories = { ...s.categories }
    delete categories[name]
    set({ categories })
    log(name, 'Control Module Class Category deleted')
    return ok(name)
  },

  // ---- Classes -----------------------------------------------------------
  createClassFromTemplate: (template, category) => {
    const s = get()
    const found = findTemplate(template)
    if (!found) return fail(`Template ${template} does not exist`)
    if (found.node.kind !== 'module-template') return fail(`${template} is a ${found.node.kind === 'fb-template' ? 'function block' : 'composite'} template; drop a Module Template to create a Control Module Class`)
    const build = TEMPLATE_DEFINITIONS[template]
    if (!build || !found.node.modeled) return fail(`Module template ${template} is not modeled in BatchLive. Try Library > ModuleTemplates > Monitoring > ANALOG.`)
    if (!s.categories[category]) return fail(`Drop the template on a Control Module Class Category (Category ${category} does not exist)`)
    const name = defaultClassName(template, n => libraryNameTaken(s, n))
    if (!requireUnlockedLock('CAN_CONFIGURE', `Create control module class ${name}`)) return fail('Requires the Can Configure key')
    set({ classes: { ...s.classes, [name]: { name, category, template, definition: build(), revision: 1 } } })
    log(name, `Control Module Class created from Module Template ${found.path.join('/')} in ${category}`)
    return ok(name)
  },

  createBlankClass: (category, raw) => {
    const s = get()
    const name = raw.trim().toUpperCase()
    if (!s.categories[category]) return fail(`Category ${category} does not exist`)
    const error = libraryNameError(name, 'Class') ?? (libraryNameTaken(s, name) ? `The name ${name} is already used in the library` : null)
    if (error) return fail(error)
    if (!requireUnlockedLock('CAN_CONFIGURE', `Create control module class ${name}`)) return fail('Requires the Can Configure key')
    set({ classes: { ...s.classes, [name]: { name, category, template: BLANK_FBD_TEMPLATE, definition: blankDefinition(), revision: 1 } } })
    log(name, `Control Module Class created in ${category} (Function Block Diagram)`)
    return ok(name)
  },

  copyClass: (source, category, next) => {
    const s = get()
    const cls = s.classes[source]
    if (!cls) return fail('Select an existing control module class')
    if (!s.categories[category]) return fail('Select an existing category')
    const name = next.trim().toUpperCase()
    const error = libraryNameError(name, 'Class')
    if (error) return fail(error)
    if (libraryNameTaken(s, name)) return fail('That name is already used in the library')
    if (!requireUnlockedLock('CAN_CONFIGURE', `Create control module class ${name}`)) return fail('Requires the Can Configure key')
    const copy = { ...cls, name, category, definition: cloneDefinition(cls.definition), revision: 1 }
    set({ classes: { ...s.classes, [name]: copy } })
    log(name, 'Created from saved class ' + source)
    return ok(name)
  },

  renameClass: (name, next) => {
    const s = get()
    const to = next.trim().toUpperCase()
    if (!s.classes[name]) return fail(`Class ${name} does not exist`)
    if (to === name) return ok(name)
    const error = libraryNameError(to, 'Class') ?? (libraryNameTaken(s, to, name) ? `The name ${to} is already used in the library` : null)
    if (error) return fail(error)
    if (!requireUnlockedLock('CAN_CONFIGURE', `Rename control module class ${name}`)) return fail('Requires the Can Configure key')
    const classes = { ...s.classes }
    classes[to] = { ...classes[name], name: to }
    delete classes[name]
    const drafts = { ...s.drafts }
    if (drafts[name]) { drafts[to] = drafts[name]; delete drafts[name] }
    const instances = Object.fromEntries(Object.entries(s.instances).map(([k, i]) => [k, i.className === name ? { ...i, className: to } : i]))
    set({ classes, drafts, instances })
    useStore.setState(m => ({ modules: Object.fromEntries(Object.entries(m.modules).map(([k, mod]) =>
      [k, mod.type === 'AI' && mod.classInstance === name ? { ...mod, classInstance: to } : mod])) }))
    log(to, `Control Module Class renamed from ${name}`)
    return ok(to)
  },

  moveClass: (name, category) => {
    const s = get()
    if (!s.classes[name]) return fail(`Class ${name} does not exist`)
    if (!s.categories[category]) return fail(`Category ${category} does not exist`)
    if (s.classes[name].category === category) return ok(name)
    if (!requireUnlockedLock('CAN_CONFIGURE', `Move control module class ${name}`)) return fail('Requires the Can Configure key')
    set({ classes: { ...s.classes, [name]: { ...s.classes[name], category } } })
    log(name, `Control Module Class moved to category ${category}`)
    return ok(name)
  },

  deleteClass: name => {
    const s = get()
    if (!s.classes[name]) return fail(`Class ${name} does not exist`)
    const users = Object.values(s.instances).filter(i => i.className === name).map(i => i.tag)
    if (users.length) return fail(`${name} is used by ${users.join(', ')}; delete those modules first`)
    if (!requireUnlockedLock('CAN_CONFIGURE', `Delete control module class ${name}`)) return fail('Requires the Can Configure key')
    const classes = { ...s.classes }
    const drafts = { ...s.drafts }
    delete classes[name]
    delete drafts[name]
    set({ classes, drafts })
    log(name, 'Control Module Class deleted')
    return ok(name)
  },

  // ---- Control Studio drafts --------------------------------------------
  draftOf: name => get().drafts[name] ?? get().classes[name]?.definition,

  editDraft: (name, edit) => {
    const s = get()
    const cls = s.classes[name]
    if (!cls) return fail(`Class ${name} does not exist`)
    const draft = cloneDefinition(s.drafts[name] ?? cls.definition)
    const error = edit(draft)
    if (error) return fail(error)
    set({ drafts: { ...s.drafts, [name]: draft } })
    return ok(name)
  },

  connect: (name, from, to) => get().editDraft(name, d => {
    const error = wireError(d, from, to)
    if (error) return error
    d.wires.push({ from, to })
  }),

  saveClass: name => {
    const s = get()
    const cls = s.classes[name]
    if (!cls) return fail(`Class ${name} does not exist`)
    const draft = s.drafts[name]
    if (!draft) return ok(name)
    for (const [path, def] of [...Object.entries(draft.params), ...Object.values(draft.blocks).flatMap(b => Object.entries(b.params).map(([p, d]) => [`${b.name}/${p}`, d] as const))]) {
      if (def.readOnly) continue
      const error = paramValueError(def, def.value)
      if (error) return fail(`${path}: ${error}`)
    }
    if (!requireUnlockedLock('CAN_CONFIGURE', `Save control module class ${name}`)) return fail('Requires the Can Configure key')
    const instances = Object.fromEntries(Object.entries(s.instances).map(([k, i]) =>
      [k, i.className === name ? { ...i, overrides: pruneOverrides(draft, i.overrides) } : i]))
    const reverted = Object.values(s.instances).filter(i => i.className === name &&
      Object.keys(i.overrides).length !== Object.keys(instances[i.tag].overrides).length).map(i => i.tag)
    const drafts = { ...s.drafts }
    delete drafts[name]
    set({ classes: { ...s.classes, [name]: { ...cls, definition: draft, revision: cls.revision + 1 } }, drafts, instances })
    log(name, `Control Module Class saved (revision ${cls.revision + 1})${reverted.length ? `; instance values reverted to the class value on ${reverted.join(', ')}` : ''}`)
    return ok(name)
  },

  discardDraft: name => {
    const drafts = { ...get().drafts }
    delete drafts[name]
    set({ drafts })
  },

  // ---- Class-based Control Modules ---------------------------------------
  createInstance: (className, area) => {
    const s = get()
    const cls = s.classes[className]
    if (!cls) return fail(`Class ${className} does not exist`)
    if (!cls.definition.blocks.AI1) return fail(`${className} has no function blocks; BatchLive creates modules from classes with an AI block. A shared module block of this class is bound to an existing module instead`)
    if (!useStore.getState().areas.includes(area)) return fail(`Area ${area} does not exist`)
    const tag = defaultInstanceName(className, t => tagTaken(s, t))
    if (!requireUnlockedLock('CAN_CONFIGURE', `Create class-based module ${tag}`)) return fail('Requires the Can Configure key')
    const inst: ClassInstance = { tag, className, area, overrides: {} }
    set({ instances: { ...s.instances, [tag]: inst } })
    const view = moduleView(cls.definition)
    const module: AnalogIndicator = {
      tag, type: 'AI', area, pv: view.pvMin, pvBad: true, classInstance: className, statusText: 'Not downloaded', ...view
    }
    useStore.setState(m => ({ modules: { ...m.modules, [tag]: module }, rev: m.rev + 1 }))
    log(tag, `Control Module created from Control Module Class ${className} in area ${area}`)
    return ok(tag)
  },

  renameInstance: (tag, next) => {
    const s = get()
    const to = key(next)
    const inst = s.instances[tag]
    if (!inst) return fail(`${tag} is not a class-based module`)
    if (to === tag) return ok(tag)
    const error = moduleNameError(to) ?? (tagTaken(s, to, tag) ? `Module ${to} already exists` : null)
    if (error) return fail(error)
    if (!requireUnlockedLock('CAN_CONFIGURE', `Rename class-based module ${tag}`)) return fail('Requires the Can Configure key')
    set({ instances: renameKey({ ...s.instances, [tag]: { ...inst, tag: to } }, tag, to),
      assignments: renameKey(s.assignments, tag, to), deployed: withoutKeys(s.deployed, [tag]) })
    useStore.setState(m => {
      const modules = { ...m.modules }
      const module = modules[tag]
      delete modules[tag]
      if (module) modules[to] = { ...module, tag: to, pvBad: true, statusText: 'Not downloaded' } as AnyModule
      return { modules, alarms: m.alarms.filter(a => a.moduleTag !== tag), rev: m.rev + 1 }
    })
    log(to, `Control Module renamed from ${tag}`)
    return ok(to)
  },

  deleteInstance: tag => {
    const s = get()
    if (!s.instances[tag]) return fail(`${tag} is not a class-based module`)
    if (!requireUnlockedLock('CAN_CONFIGURE', `Delete class-based module ${tag}`)) return fail('Requires the Can Configure key')
    set({ instances: withoutKeys(s.instances, [tag]), assignments: withoutKeys(s.assignments, [tag]), deployed: withoutKeys(s.deployed, [tag]) })
    useStore.setState(m => ({ modules: withoutKeys(m.modules, [tag]), alarms: m.alarms.filter(a => a.moduleTag !== tag), rev: m.rev + 1 }))
    log(tag, 'Class-based Control Module deleted')
    return ok(tag)
  },

  setOverride: (tag, path, value) => {
    const s = get()
    const inst = s.instances[tag]
    const cls = inst && s.classes[inst.className]
    if (!inst || !cls) return fail(`${tag} is not a class-based module`)
    const def = getParam(cls.definition, path)
    if (!def) return fail(`${tag} has no parameter ${path}`)
    if (!instanceConfigurable(def)) return fail(`${path} is not configurable on instances. Check "Allow instance value to be configured" on class ${cls.name} and save it.`)
    if (value !== null) {
      const error = paramValueError(def, value)
      if (error) return fail(error)
    }
    if (!requireUnlockedLock('CAN_CONFIGURE', `Configure class-based module ${tag} ${path}`)) return fail('Requires the Can Configure key')
    const overrides = { ...inst.overrides }
    if (value === null) delete overrides[path]
    else overrides[path] = JSON.parse(JSON.stringify(value)) as ParamValue
    set({ instances: { ...s.instances, [tag]: { ...inst, overrides } } })
    log(tag, value === null ? `${path} reset to use the default value from library object ${cls.name}` : `${path} instance value configured`)
    return ok(tag)
  },

  // ---- Assignment and download -------------------------------------------
  assignArea: (area, controller) => {
    const s = get()
    const main = useStore.getState()
    if (!main.areas.includes(area)) return fail(`Area ${area} does not exist`)
    if (!main.hardware.controllers[controller]) return fail(`Controller ${controller} does not exist`)
    const tags = [...Object.values(main.modules).filter(m => m.area === area).map(m => m.tag),
      ...libraryHooks.areaTags.flatMap(fn => fn(area))]
    if (!requireUnlockedLock('CAN_CONFIGURE', `Assign area ${area} to controller ${controller}`)) return fail('Requires the Can Configure key')
    set({ assignments: { ...s.assignments, ...Object.fromEntries(tags.map(t => [t, controller])) } })
    libraryHooks.areaAssigned.forEach(fn => fn(area, controller))
    log(controller, `Area ${area} assigned: ${tags.length} module(s) now assigned to ${controller}`)
    return ok(tags)
  },

  assignModule: (tag, controller) => {
    const s = get()
    const main = useStore.getState()
    if (!main.modules[tag]) return fail(`Module ${tag} does not exist`)
    if (controller !== null && !main.hardware.controllers[controller]) return fail(`Controller ${controller} does not exist`)
    if (!requireUnlockedLock('CAN_CONFIGURE', `Assign ${tag} to controller ${controller ?? '(none)'}`)) return fail('Requires the Can Configure key')
    const assignments = { ...s.assignments }
    if (controller === null) delete assignments[tag]
    else assignments[tag] = controller
    set({ assignments })
    log(tag, controller ? `Assigned to controller ${controller}` : 'Controller assignment removed')
    return ok(tag)
  },

  downloadController: controller => {
    const main = useStore.getState()
    const c = main.hardware.controllers[controller]
    if (!c) return fail(`Controller ${controller} does not exist`)
    if (!c.commissioned) return fail(`Controller ${controller} is not commissioned`)
    if (controllerIsDown(c)) return fail(`Controller ${controller} is not communicating`)
    if (!requireUnlockedLock('CAN_DOWNLOAD', `Download controller ${controller}`)) return fail('Requires the Can Download key')
    const s = get()
    const tags = Object.entries(s.assignments).filter(([, ctl]) => ctl === controller).map(([t]) => t).sort()
    const report = deploy(s, tags, controller, controller)
    for (const hook of libraryHooks.controllerDownload) {
      const extra = hook(controller)
      report.report.downloaded.push(...extra.downloaded)
      report.report.warnings.push(...extra.warnings)
    }
    set({ deployed: { ...s.deployed, ...report.deployed }, lastDownload: report.report })
    log(controller, `Controller downloaded: ${report.report.downloaded.length} module(s)${report.report.warnings.length ? `, ${report.report.warnings.length} warning(s)` : ''}`)
    return ok(report.report)
  },

  downloadModule: tag => {
    const s = get()
    const controller = s.assignments[tag]
    if (!s.instances[tag] && !useStore.getState().modules[tag]) return fail(`Module ${tag} does not exist`)
    if (!controller) return fail(`${tag} is not assigned to a controller. Drag its area onto a controller (or Assign ▸ to a node) first.`)
    const c = useStore.getState().hardware.controllers[controller]
    if (!c || controllerIsDown(c)) return fail(`Controller ${controller} is not communicating`)
    if (!requireUnlockedLock('CAN_DOWNLOAD', `Download class-based module ${tag}`)) return fail('Requires the Can Download key')
    const report = deploy(s, [tag], controller, tag)
    set({ deployed: { ...s.deployed, ...report.deployed }, lastDownload: report.report })
    log(tag, `Module downloaded to ${controller}`)
    return ok(report.report)
  },

  // ---- Runtime -------------------------------------------------------------
  step: dt => {
    const s = get()
    const main = useStore.getState()
    const read = makeReader(s)
    const patches: Record<string, Partial<AnalogIndicator>> = {}
    for (const inst of Object.values(s.instances)) {
      const m = main.modules[inst.tag]
      const cls = s.classes[inst.className]
      if (m?.type !== 'AI' || !cls) continue
      const dep = s.deployed[inst.tag]
      const c = dep ? main.hardware.controllers[dep.controller] : undefined
      const runtime: AiRuntime = !dep ? { pv: m.pv, bad: true, status: 'Not downloaded' } :
        !controllerUp(c) ? { pv: m.pv, bad: true, status: `Bad: controller ${dep.controller} is not communicating` } :
          executeAi(dep.definition, read, m.pvBad ? undefined : m.pv, dt)
      const view = moduleView(dep?.definition ?? resolveInstance(cls, inst))
      const next: Partial<AnalogIndicator> = { ...view, pv: runtime.pv, pvBad: runtime.bad, statusText: runtime.status }
      if ((Object.keys(next) as (keyof AnalogIndicator)[]).some(k => JSON.stringify(next[k]) !== JSON.stringify(m[k]))) patches[inst.tag] = next
    }
    if (Object.keys(patches).length) {
      useStore.setState(state => ({ modules: { ...state.modules, ...Object.fromEntries(Object.entries(patches)
        .filter(([tag]) => state.modules[tag]?.type === 'AI')
        .map(([tag, patch]) => [tag, { ...state.modules[tag], ...patch } as AnyModule])) } }))
    }
  }
}))

function deploy(s: LibraryState, tags: string[], controller: string, target: string): { deployed: Record<string, DeployedModule>; report: DownloadReport } {
  const read = makeReader(s)
  const deployed: Record<string, DeployedModule> = {}
  const warnings: string[] = []
  const at = useStore.getState().time
  const draftsWarned = new Set<string>()
  for (const tag of tags) {
    const inst = s.instances[tag]
    if (!inst) continue
    const cls = s.classes[inst.className]
    if (!cls) { warnings.push(`${tag}: class ${inst.className} no longer exists; not downloaded`); continue }
    if (s.drafts[cls.name] && !draftsWarned.has(cls.name)) {
      draftsWarned.add(cls.name)
      warnings.push(`Class ${cls.name} has unsaved Control Studio changes; the saved configuration was downloaded`)
    }
    const definition = resolveInstance(cls, inst)
    warnings.push(...referenceWarnings(tag, definition, read))
    deployed[tag] = { definition, controller, at, classRevision: cls.revision }
  }
  return { deployed, report: { target, at, downloaded: tags, warnings } }
}

/** Parameter rows for an instance's Explorer contents pane. */
export function instanceContents(tag: string): { path: string; name: string; value: ParamValue; overridden: boolean; type: string }[] {
  const s = useLibrary.getState()
  const inst = s.instances[tag]
  const cls = inst && s.classes[inst.className]
  if (!inst || !cls) return []
  return configurableParams(cls.definition).map(p => ({
    path: p.path, name: p.name, type: p.def.type, overridden: p.path in inst.overrides,
    value: p.path in inst.overrides ? inst.overrides[p.path] : p.def.value
  }))
}

useStore.subscribe((state, previous) => {
  const dt = (state.time - previous.time) / 1000
  if (dt > 0 && dt < 5) useLibrary.getState().step(dt)
  if (state.modules !== previous.modules) {
    const lib = useLibrary.getState()
    const gone = Object.keys(lib.instances).filter(tag => !state.modules[tag])
    if (gone.length) {
      useLibrary.setState({ instances: withoutKeys(lib.instances, gone), deployed: withoutKeys(lib.deployed, gone), assignments: withoutKeys(lib.assignments, gone) })
    }
  }
})

export function batchNamedSets(): Record<string, NamedSetDefinition> {
  const set = (name: string, description: string, entries: [string, number][]): NamedSetDefinition => ({
    name, description, entries: entries.map(([n, value]) => ({ name: n, value, visible: true, userSelectable: true }))
  })
  return {
    EM_COMMAND: set('EM_COMMAND', 'Equipment commands', [['Start', 1], ['Stop', 2], ['Idle', 255]]),
    'vlvnc-sp': set('vlvnc-sp', 'Normally closed valve setpoint', [['CLOSE', 0], ['OPEN', 1]]),
    'vlvnc-pv': set('vlvnc-pv', 'Normally closed valve state', [['CLOSED', 0], ['OPEN', 1], ['TRAVEL', 2]]),
    'vlvnc-2stage-sp': set('vlvnc-2stage-sp', '2 stage valve setpoint', [['CLOSE', 0], ['DRIBBLE', 1], ['BULK', 2]]),
    'vlvnc-2stage-pv': set('vlvnc-2stage-pv', '2 stage valve state', [['CLOSED', 0], ['DRIBBLE', 1], ['BULK', 2], ['TRAVEL', 3]]),
    'vlvnc2stage-sp': set('vlvnc2stage-sp', '2 stage valve setpoint', [['CLOSE', 0], ['DRIBBLE', 1], ['BULK', 2]]),
    'vlvnc2stage-pv': set('vlvnc2stage-pv', '2 stage valve state', [['CLOSED', 0], ['DRIBBLE', 1], ['BULK', 2], ['TRAVEL', 3]]),
    'mtr2-sp': set('mtr2-sp', 'Two state motor setpoint', [['STOP', 0], ['START', 1]]),
    'mtr2-pv': set('mtr2-pv', 'Two state motor state', [['STOPPED', 0], ['RUNNING', 1], ['TRAVEL', 2]]),
    phase_failures: set('phase_failures', 'Phase failure messages', [['Ok', 0], ['Watchdog', 1], ['Write Req.', 2], ['Switchover', 3], ['Undefined', 255]]),
    '$phase_restart_types': set('$phase_restart_types', 'Phase restart behavior', [['Continue', 0], ['From_Start', 1]])
  }
}
