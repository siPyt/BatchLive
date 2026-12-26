import { newId, nextName, type PhaseRoute, type PhaseSfc, type StepDef, type TransitionDef } from './batchConfig'

/**
 * Control Studio draws a phase composite as an SFC with alternate (selective) branches: a step fans out to several
 * transitions, each leading to its own sequence, and legs rejoin at a later step or end in a termination.
 * The model stays steps[i] + transitions[i]; a step with routes uses them instead of its ordinary transition,
 * and the first TRUE route wins.
 */
export interface PhaseEdge {
  from: number
  /** null terminates the composite. */
  to: number | null
  /** Index into sfc.routes, or null for the step's ordinary transition. */
  route: number | null
  name: string
  condition: string
  /** Drawn left of the step's trunk. */
  left: boolean
  back: boolean
}

export interface PhaseLayout {
  row: number[]
  col: number[]
  /** Column of the vertical leg each edge leaves its step on. */
  leg: number[]
  edges: PhaseEdge[]
  rows: number
  cols: number
}

export const routeName = (r: PhaseRoute, k: number): string => r.name ?? `${r.from}_T${k + 1}`

export function phaseEdges(sfc: PhaseSfc): Omit<PhaseEdge, 'back'>[] {
  const out: Omit<PhaseEdge, 'back'>[] = []
  sfc.steps.forEach((step, i) => {
    const routed = (sfc.routes ?? []).map((r, route) => ({ r, route })).filter(x => x.r.from === step.name)
    if (routed.length) {
      routed.forEach(({ r, route }, k) => {
        const to = r.to === null ? -1 : sfc.steps.findIndex(s => s.name === r.to)
        out.push({ from: i, to: r.to === null || to < 0 ? null : to, route, name: routeName(r, k), condition: r.condition, left: !!r.left })
      })
      return
    }
    const tr = sfc.transitions[i]
    if (tr) out.push({ from: i, to: i + 1 < sfc.steps.length ? i + 1 : null, route: null, name: tr.name, condition: tr.condition, left: false })
  })
  return out
}

export function layoutPhaseSfc(sfc: PhaseSfc): PhaseLayout {
  const raw = phaseEdges(sfc)
  const n = sfc.steps.length
  const state: (0 | 1 | 2)[] = Array(n).fill(0)
  const back = new Set<number>()
  const post: number[] = []
  const visit = (i: number): void => {
    state[i] = 1
    raw.forEach((e, k) => {
      if (e.from !== i || e.to === null) return
      if (state[e.to] === 1) back.add(k)
      else if (!state[e.to]) visit(e.to)
    })
    state[i] = 2
    post.push(i)
  }
  if (n) visit(0)
  const order = [...post].reverse()
  const row = Array<number>(n).fill(0)
  for (const i of order) raw.forEach((e, k) => { if (e.from === i && e.to !== null && !back.has(k)) row[e.to] = Math.max(row[e.to], row[i] + 1) })

  // Columns are slots in a left-to-right list: a step's legs before its trunk get slots just left of the step,
  // legs after it just right, so the step sits over its trunk as in DeltaV.
  const slots: number[] = []
  const slotOf = Array<number | undefined>(n).fill(undefined)
  const legSlot = Array<number>(raw.length).fill(-1)
  const pos = (s: number): number => slots.indexOf(s)
  if (n) { slotOf[0] = 0; slots.push(0) }
  let nextSlot = 1
  const incoming = (i: number): number[] => raw.flatMap((e, k) => (e.to === i && !back.has(k) ? [e.from] : []))
  for (const i of order) {
    // Convergence: a step that several branches return to sits under the middle of the steps feeding it, like the
    // joined legs on slide 6-28 (with two branches, the left one). Fall back to the leftmost if that place is taken.
    const parents = incoming(i).filter(p => slotOf[p] !== undefined)
    if (parents.length > 1) {
      const byPos = parents.map(p => slotOf[p]!).sort((a, b) => pos(a) - pos(b))
      const taken = (s: number): boolean => sfc.steps.some((_, j) => j !== i && slotOf[j] === s && row[j] === row[i])
      const middle = byPos[Math.floor((byPos.length - 1) / 2)]
      slotOf[i] = taken(middle) ? byPos[0] : middle
    }
    const home = slotOf[i] ?? 0
    const outs = raw.map((e, k) => ({ e, k })).filter(x => x.e.from === i && !back.has(x.k))
    const firstRight = outs.findIndex(x => !x.e.left)
    const trunk = firstRight < 0 ? outs.length - 1 : firstRight
    let rightOf = home
    outs.forEach(({ e, k }, j) => {
      let s = home
      if (j < trunk) { s = nextSlot++; slots.splice(pos(home), 0, s) }
      else if (j > trunk) { s = nextSlot++; slots.splice(pos(rightOf) + 1, 0, s); rightOf = s }
      legSlot[k] = s
      if (e.to !== null && slotOf[e.to] === undefined) slotOf[e.to] = s
    })
  }
  const col = slotOf.map(s => (s === undefined ? undefined : pos(s)))
  const leg = legSlot.map(s => (s < 0 ? 0 : pos(s)))
  // Steps unreachable from the initial step are stacked below the chart.
  const maxRow = Math.max(-1, ...order.map(i => row[i]))
  let extra = 0
  sfc.steps.forEach((_, i) => { if (!state[i]) { row[i] = maxRow + 1 + extra++; col[i] = 0 } })
  const finalCol = col.map(c => c ?? 0)
  raw.forEach((e, k) => { if (back.has(k)) leg[k] = finalCol[e.from] })
  return { row, col: finalCol, leg, edges: raw.map((e, k) => ({ ...e, back: back.has(k) })), rows: Math.max(1, ...row.map(r => r + 1)),
    cols: Math.max(1, ...finalCol.map(c => c + 1), ...leg.map(c => c + 1)) }
}

export const isBranched = (sfc: PhaseSfc): boolean => !!sfc.routes?.length

export type EdgeRef = { i: number; route: number | null }

/** Make a step's ordinary transition an explicit route so it can be redirected or sit beside alternates. */
function explicit(sfc: PhaseSfc, i: number): PhaseSfc {
  const step = sfc.steps[i]
  if (sfc.routes?.some(r => r.from === step.name)) return sfc
  const tr = sfc.transitions[i]
  const route: PhaseRoute = { from: step.name, to: sfc.steps[i + 1]?.name ?? null, condition: tr?.condition ?? 'TRUE', name: tr?.name }
  return { ...sfc, routes: [...(sfc.routes ?? []), route] }
}

/** Without a route of its own, the last step would flow into steps appended after it. */
function freezeLast(sfc: PhaseSfc): PhaseSfc {
  return sfc.steps.length ? explicit(sfc, sfc.steps.length - 1) : sfc
}

/**
 * Alternate Branch: another transition leaves the step and ends in a termination until it is connected. Like DeltaV's
 * Branch it adds only the transition: Add Step/Sequence puts steps on it, Connect To joins it to an existing step
 * (convergence without a step). A left branch becomes the step's leftmost leg (evaluated first), a right branch its rightmost.
 */
export function addBranch(sfc: PhaseSfc, i: number, side: 'left' | 'right' = 'right'): PhaseSfc | string {
  const step = sfc.steps[i]
  if (!step) return 'Select a step or transition first'
  if (sfc.steps.length + sfc.transitions.length + 1 > 127) return 'Do not configure more than 127 steps and transitions in any level'
  const next = explicit(sfc, i)
  const leg: PhaseRoute = { from: step.name, to: null, condition: 'TRUE', name: nextName(next, 'T'), ...(side === 'left' ? { left: true } : {}) }
  const routes = [...(next.routes ?? [])]
  if (side === 'left') routes.splice(routes.findIndex(r => r.from === step.name), 0, leg)
  else routes.push(leg)
  return { ...next, routes }
}

/** Add Sequence/Step inside a branched chart: splice new steps onto the transition so the chain stays connected. */
export function insertOnEdge(sfc: PhaseSfc, ref: EdgeRef, count: number): PhaseSfc | string {
  if (!sfc.steps[ref.i]) return 'Select a step or transition first'
  if (sfc.steps.length + sfc.transitions.length + 2 * count > 127) return 'Do not configure more than 127 steps and transitions in any level'
  let next = freezeLast(ref.route === null ? explicit(sfc, ref.i) : sfc)
  const step = next.steps[ref.i]
  const index = ref.route ?? (next.routes ?? []).findIndex(r => r.from === step.name)
  const oldTarget = next.routes?.[index]?.to ?? null
  const created: { step: StepDef; tr: TransitionDef }[] = []
  for (let k = 0; k < count; k++) {
    const s: StepDef = { id: newId('s'), name: nextName(next, 'S'), description: '', actions: [] }
    next = { ...next, steps: [...next.steps, s] }
    const t: TransitionDef = { id: newId('t'), name: nextName(next, 'T'), description: '', condition: 'TRUE' }
    next = { ...next, transitions: [...next.transitions, t] }
    created.push({ step: s, tr: t })
  }
  const routes = (next.routes ?? []).map((r, k) => (k === index ? { ...r, to: created[0].step.name } : r))
  created.forEach(({ step: s, tr }, k) => routes.push({ from: s.name, to: created[k + 1]?.step.name ?? oldTarget, condition: tr.condition, name: tr.name }))
  return { ...next, routes }
}

export function edgeAt(sfc: PhaseSfc, ref: EdgeRef): PhaseEdge | undefined {
  return layoutPhaseSfc(sfc).edges.find(e => e.from === ref.i && e.route === ref.route)
}

/** Redirect a transition to another step, or to a termination (null). */
export function connectEdge(sfc: PhaseSfc, ref: EdgeRef, target: string | null): PhaseSfc | string {
  if (target !== null && !sfc.steps.some(s => s.name === target)) return `Step ${target} does not exist`
  const base = ref.route === null ? explicit(sfc, ref.i) : sfc
  const step = sfc.steps[ref.i]
  const index = ref.route ?? (base.routes ?? []).findIndex(r => r.from === step.name)
  const routes = (base.routes ?? []).map((r, k) => (k === index ? { ...r, to: target } : r))
  return { ...base, routes }
}

/**
 * Convergence: every open leg end - a transition that terminates - joins the step `target`, so the
 * branches come together there. Legs that already run on from `target` are left alone (joining them would make a loop).
 */
export function convergeBranches(sfc: PhaseSfc, target: number): PhaseSfc | string {
  const step = sfc.steps[target]
  if (!step) return 'Select the step the branches should join'
  const edges = phaseEdges(sfc)
  const reachable = (from: number[]): Set<number> => {
    const seen = new Set<number>(from)
    const todo = [...from]
    while (todo.length) {
      const cur = todo.pop()!
      for (const e of edges) if (e.from === cur && e.to !== null && !seen.has(e.to)) { seen.add(e.to); todo.push(e.to) }
    }
    return seen
  }
  const live = reachable([0])
  const below = reachable([target])
  const open = edges.filter(e => e.to === null && live.has(e.from) && !below.has(e.from))
  if (!open.length) return `No open branch ends to join to ${step.name}`
  let next = sfc
  for (const e of open) {
    const r = connectEdge(next, { i: e.from, route: e.route }, step.name)
    if (typeof r === 'string') return r
    next = r
  }
  return next
}

export function editEdge(sfc: PhaseSfc, ref: EdgeRef, patch: { name: string; condition: string; description?: string }): PhaseSfc | string {
  if (ref.route === null) {
    return { ...sfc, transitions: sfc.transitions.map((t, k) => (k === ref.i ? { ...t, name: patch.name, condition: patch.condition, description: patch.description ?? t.description } : t)) }
  }
  const old = sfc.routes?.[ref.route]
  if (!old) return 'That transition no longer exists'
  const shadow = sfc.steps.findIndex(s => s.name === old.from)
  return { ...sfc,
    transitions: sfc.transitions.map((t, k) => (k === shadow && t.name === old.name ? { ...t, name: patch.name, condition: patch.condition } : t)),
    routes: (sfc.routes ?? []).map((r, k) => (k === ref.route ? { ...r, name: patch.name, condition: patch.condition } : r)) }
}

/** Remove one alternate. The step keeps at least one route so it never silently falls through to another step. */
export function deleteBranch(sfc: PhaseSfc, ref: EdgeRef): PhaseSfc | string {
  if (ref.route === null) return 'Only alternate branches can be deleted; delete the step to remove its transition'
  const route = sfc.routes?.[ref.route]
  if (!route) return 'That branch no longer exists'
  if ((sfc.routes ?? []).filter(r => r.from === route.from).length <= 1) return 'A step needs at least one transition'
  return { ...sfc, routes: (sfc.routes ?? []).filter((_, k) => k !== ref.route) }
}

export function routeNames(sfc: PhaseSfc): string[] {
  return (sfc.routes ?? []).flatMap(r => (r.name ? [r.name] : []))
}
