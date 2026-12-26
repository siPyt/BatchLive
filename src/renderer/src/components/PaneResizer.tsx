import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'

/** Persisted pane size (px) stored in localStorage so the operator's layout survives reloads. */
export function usePersistentSize(key: string, initial: number): [number, (value: number) => void] {
  const [value, setValue] = useState<number>(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
      const n = raw != null ? Number(raw) : NaN
      return Number.isFinite(n) ? n : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, String(value))
      }
    } catch {
      /* storage unavailable (private mode) — keep the in-memory value */
    }
  }, [key, value])
  return [value, setValue]
}

export interface PaneResizerProps {
  /** 'x' resizes a width by dragging left/right; 'y' resizes a height by dragging up/down. */
  axis: 'x' | 'y'
  /** +1 when the resized pane precedes the handle (grows dragging toward the end),
   *  -1 when it follows the handle (grows dragging toward the start). */
  sign: 1 | -1
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  label: string
  className?: string
  onReset?: () => void
}

/** A VS Code / DeltaV-style draggable splitter. Drag to resize the neighbouring pane; arrow keys nudge it; double-click resets. */
export function PaneResizer({
  axis,
  sign,
  value,
  min,
  max,
  onChange,
  label,
  className,
  onReset
}: PaneResizerProps): JSX.Element {
  const safeMax = Math.max(min, max)
  const clamp = (v: number): number => Math.max(min, Math.min(safeMax, v))
  const effectiveValue = clamp(value)

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const start = axis === 'x' ? event.clientX : event.clientY
    const base = effectiveValue
    const target = event.currentTarget
    const bodyClass = axis === 'x' ? 'resizing-col' : 'resizing-row'
    try {
      target.setPointerCapture(event.pointerId)
    } catch {
      /* synthetic test pointer events may not have active pointerId */
    }
    target.classList.add('dragging')
    if (typeof document !== 'undefined') {
      document.body.classList.add(bodyClass)
    }

    const move = (ev: PointerEvent): void => {
      const pos = axis === 'x' ? ev.clientX : ev.clientY
      onChange(clamp(Math.round(base + (pos - start) * sign)))
    }
    const finish = (): void => {
      target.classList.remove('dragging')
      if (typeof document !== 'undefined') {
        document.body.classList.remove(bodyClass)
      }
      try {
        target.releasePointerCapture(event.pointerId)
      } catch {
        /* pointer already released */
      }
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 48 : 16
    if (axis === 'x' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      onChange(clamp(effectiveValue + (event.key === 'ArrowRight' ? 1 : -1) * sign * step))
    } else if (axis === 'y' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault()
      onChange(clamp(effectiveValue + (event.key === 'ArrowDown' ? 1 : -1) * sign * step))
    } else if (onReset && event.key === '0' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      onReset()
    }
  }

  return (
    <div
      className={`pane-resizer pane-resizer-${axis}${className ? ` ${className}` : ''}`}
      role="separator"
      tabIndex={0}
      title={onReset ? `${label} (drag to resize, double-click to reset)` : label}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-label={label}
      aria-valuenow={Math.round(effectiveValue)}
      aria-valuemin={min}
      aria-valuemax={Math.round(safeMax)}
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset ? e => { e.preventDefault(); e.stopPropagation(); onReset() } : undefined}
      onKeyDown={handleKeyDown}
    />
  )
}

/* ============================================================================
 * Modern DeltaV Control Studio (.cs7-*) Responsive Resizable Workspace
 * ============================================================================ */

export interface Cs7LayoutState {
  leftWidth: number
  minLeft: number
  maxLeft: number
  setLeftWidth: (v: number) => void
  resetLeftWidth: () => void

  hierHeight: number
  minHier: number
  maxHier: number
  setHierHeight: (v: number) => void
  resetHierHeight: () => void

  hierTreeWidth: number
  minHierTree: number
  maxHierTree: number
  setHierTreeWidth: (v: number) => void
  resetHierTreeWidth: () => void

  paletteWidth: number
  minPalette: number
  maxPalette: number
  setPaletteWidth: (v: number) => void
  resetPaletteWidth: () => void

  alarmsHeight: number
  minAlarms: number
  maxAlarms: number
  setAlarmsHeight: (v: number) => void
  resetAlarmsHeight: () => void

  setContainerSize: (size: { width: number; height: number }) => void
  resetAllPanes: () => void
}

const Cs7LayoutContext = createContext<Cs7LayoutState | null>(null)

export interface Cs7LayoutDefaults {
  storagePrefix?: string
  defaultLeftWidth?: number
  defaultHierHeight?: number
  defaultHierTreeWidth?: number
  defaultPaletteWidth?: number
  defaultAlarmsHeight?: number
}

function useBuildCs7LayoutState({
  storagePrefix = 'cs7',
  defaultLeftWidth = 260,
  defaultHierHeight = 108,
  defaultHierTreeWidth = 122,
  defaultPaletteWidth = 248,
  defaultAlarmsHeight = 112
}: Cs7LayoutDefaults = {}): Cs7LayoutState {
  const [rawLeft, setLeftWidth] = usePersistentSize(`${storagePrefix}.leftWidth`, defaultLeftWidth)
  const [rawHier, setHierHeight] = usePersistentSize(`${storagePrefix}.hierHeight`, defaultHierHeight)
  const [rawHierTree, setHierTreeWidth] = usePersistentSize(`${storagePrefix}.hierTreeWidth`, defaultHierTreeWidth)
  const [rawPalette, setPaletteWidth] = usePersistentSize(`${storagePrefix}.paletteWidth`, defaultPaletteWidth)
  const [rawAlarms, setAlarmsHeight] = usePersistentSize(`${storagePrefix}.alarmsHeight`, defaultAlarmsHeight)
  const [container, setContainerSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 })

  const clampNum = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(Math.max(lo, hi), v))

  const minLeft = 156
  const maxLeft = container.width > 0 ? Math.max(240, Math.min(780, container.width - 210)) : 700
  const leftWidth = clampNum(rawLeft, minLeft, maxLeft)

  const minHier = 42
  const maxHier = container.height > 0 ? Math.max(150, Math.min(540, container.height - 56)) : 440
  const hierHeight = clampNum(rawHier, minHier, maxHier)

  const minHierTree = 60
  const maxHierTree = Math.max(92, leftWidth - 68)
  const hierTreeWidth = clampNum(rawHierTree, minHierTree, maxHierTree)

  const minPalette = 120
  const maxPalette = container.width > 0 ? Math.max(180, Math.min(600, container.width - leftWidth - 150)) : 540
  const paletteWidth = clampNum(rawPalette, minPalette, maxPalette)

  const minAlarms = 44
  const maxAlarms = container.height > 0 ? Math.max(150, Math.min(580, container.height - 56)) : 520
  const alarmsHeight = clampNum(rawAlarms, minAlarms, maxAlarms)

  return useMemo<Cs7LayoutState>(
    () => ({
      leftWidth,
      minLeft,
      maxLeft,
      setLeftWidth,
      resetLeftWidth: () => setLeftWidth(defaultLeftWidth),

      hierHeight,
      minHier,
      maxHier,
      setHierHeight,
      resetHierHeight: () => setHierHeight(defaultHierHeight),

      hierTreeWidth,
      minHierTree,
      maxHierTree,
      setHierTreeWidth,
      resetHierTreeWidth: () => setHierTreeWidth(defaultHierTreeWidth),

      paletteWidth,
      minPalette,
      maxPalette,
      setPaletteWidth,
      resetPaletteWidth: () => setPaletteWidth(defaultPaletteWidth),

      alarmsHeight,
      minAlarms,
      maxAlarms,
      setAlarmsHeight,
      resetAlarmsHeight: () => setAlarmsHeight(defaultAlarmsHeight),

      setContainerSize,
      resetAllPanes: () => {
        setLeftWidth(defaultLeftWidth)
        setHierHeight(defaultHierHeight)
        setHierTreeWidth(defaultHierTreeWidth)
        setPaletteWidth(defaultPaletteWidth)
        setAlarmsHeight(defaultAlarmsHeight)
      }
    }),
    [
      leftWidth,
      minLeft,
      maxLeft,
      setLeftWidth,
      defaultLeftWidth,
      hierHeight,
      minHier,
      maxHier,
      setHierHeight,
      defaultHierHeight,
      hierTreeWidth,
      minHierTree,
      maxHierTree,
      setHierTreeWidth,
      defaultHierTreeWidth,
      paletteWidth,
      minPalette,
      maxPalette,
      setPaletteWidth,
      defaultPaletteWidth,
      alarmsHeight,
      minAlarms,
      maxAlarms,
      setAlarmsHeight,
      defaultAlarmsHeight
    ]
  )
}

export function Cs7LayoutProvider({
  children,
  ...defaults
}: Cs7LayoutDefaults & { children: ReactNode }): JSX.Element {
  const layout = useBuildCs7LayoutState(defaults)
  return <Cs7LayoutContext.Provider value={layout}>{children}</Cs7LayoutContext.Provider>
}

export function useCs7Layout(): Cs7LayoutState | null {
  return useContext(Cs7LayoutContext)
}

/** Responsive `.cs7-main` workspace container that exposes CSS size variables and measures viewport bounds. */
export function Cs7Main({
  className,
  style,
  children,
  ...defaults
}: Cs7LayoutDefaults & {
  className?: string
  style?: CSSProperties
  children: ReactNode
}): JSX.Element {
  const parentCtx = useContext(Cs7LayoutContext)
  if (parentCtx) {
    return (
      <Cs7MainInner layout={parentCtx} className={className} style={style}>
        {children}
      </Cs7MainInner>
    )
  }
  return (
    <Cs7LayoutProvider {...defaults}>
      <Cs7MainWithContext className={className} style={style}>
        {children}
      </Cs7MainWithContext>
    </Cs7LayoutProvider>
  )
}

function Cs7MainWithContext({
  className,
  style,
  children
}: {
  className?: string
  style?: CSSProperties
  children: ReactNode
}): JSX.Element {
  const layout = useContext(Cs7LayoutContext)!
  return (
    <Cs7MainInner layout={layout} className={className} style={style}>
      {children}
    </Cs7MainInner>
  )
}

function Cs7MainInner({
  layout,
  className,
  style,
  children
}: {
  layout: Cs7LayoutState
  className?: string
  style?: CSSProperties
  children: ReactNode
}): JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null)
  const { setContainerSize } = layout

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = (): void => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ width: Math.round(rect.width), height: Math.round(rect.height) })
      }
    }
    update()
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => update())
      ro.observe(el)
      return () => ro.disconnect()
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    return undefined
  }, [setContainerSize])

  const mergedStyle: CSSProperties = {
    ...style,
    ['--cs7-left-w' as string]: `${layout.leftWidth}px`,
    ['--cs7-hier-h' as string]: `${layout.hierHeight}px`,
    ['--cs7-hier-tree-w' as string]: `${layout.hierTreeWidth}px`,
    ['--cs7-palette-w' as string]: `${layout.paletteWidth}px`,
    ['--cs7-alarms-h' as string]: `${layout.alarmsHeight}px`
  }

  return (
    <div ref={ref} className={`cs7-main${className ? ` ${className}` : ''}`} style={mergedStyle}>
      {children}
    </div>
  )
}

/** Vertical splitter between `.cs7-left` (Hierarchy + Parameter views) and `.cs7-right` (Diagram + Palette + Alarms). */
export function Cs7LeftResizer({ label = 'Resize left Hierarchy and Parameter pane' }: { label?: string }): JSX.Element | null {
  const ctx = useContext(Cs7LayoutContext)
  if (!ctx) return null
  return (
    <PaneResizer
      className="cs7-resizer cs7-resizer-left"
      axis="x"
      sign={1}
      value={ctx.leftWidth}
      min={ctx.minLeft}
      max={ctx.maxLeft}
      onChange={ctx.setLeftWidth}
      onReset={ctx.resetLeftWidth}
      label={label}
    />
  )
}

/** Horizontal splitter inside `.cs7-left` between `.cs7-hier` (Hierarchy View) and `.cs7-params` (Parameter View). */
export function Cs7HierResizer({ label = 'Resize Hierarchy and Parameter views' }: { label?: string }): JSX.Element | null {
  const ctx = useContext(Cs7LayoutContext)
  if (!ctx) return null
  return (
    <PaneResizer
      className="cs7-resizer cs7-resizer-hier"
      axis="y"
      sign={1}
      value={ctx.hierHeight}
      min={ctx.minHier}
      max={ctx.maxHier}
      onChange={ctx.setHierHeight}
      onReset={ctx.resetHierHeight}
      label={label}
    />
  )
}

/** Vertical splitter inside `.cs7-hier` between `.cs7-hier-tree` and `.cs7-hier-list`. */
export function Cs7HierTreeResizer({ label = 'Resize Hierarchy tree and block list' }: { label?: string }): JSX.Element | null {
  const ctx = useContext(Cs7LayoutContext)
  if (!ctx) return null
  return (
    <PaneResizer
      className="cs7-resizer cs7-resizer-hiertree"
      axis="x"
      sign={1}
      value={ctx.hierTreeWidth}
      min={ctx.minHierTree}
      max={ctx.maxHierTree}
      onChange={ctx.setHierTreeWidth}
      onReset={ctx.resetHierTreeWidth}
      label={label}
    />
  )
}

/** Vertical splitter inside `.cs7-upper` between `.cs7-diagram` and `.cs7-palette` (right-to-left or left-to-right). */
export function Cs7PaletteResizer({
  paletteLeft = false,
  label = 'Resize Palette pane'
}: {
  paletteLeft?: boolean
  label?: string
}): JSX.Element | null {
  const ctx = useContext(Cs7LayoutContext)
  if (!ctx) return null
  return (
    <PaneResizer
      className="cs7-resizer cs7-resizer-palette"
      axis="x"
      sign={paletteLeft ? 1 : -1}
      value={ctx.paletteWidth}
      min={ctx.minPalette}
      max={ctx.maxPalette}
      onChange={ctx.setPaletteWidth}
      onReset={ctx.resetPaletteWidth}
      label={label}
    />
  )
}

/** Horizontal splitter inside `.cs7-right` between `.cs7-upper` and `.cs7-alarms` (Alarm View / Action View). */
export function Cs7AlarmsResizer({ label = 'Resize Alarm View' }: { label?: string }): JSX.Element | null {
  const ctx = useContext(Cs7LayoutContext)
  if (!ctx) return null
  return (
    <PaneResizer
      className="cs7-resizer cs7-resizer-alarms"
      axis="y"
      sign={-1}
      value={ctx.alarmsHeight}
      min={ctx.minAlarms}
      max={ctx.maxAlarms}
      onChange={ctx.setAlarmsHeight}
      onReset={ctx.resetAlarmsHeight}
      label={label}
    />
  )
}
