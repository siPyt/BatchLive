import { useEffect } from 'react'
import { create } from 'zustand'
import { SimulatorDialog } from './SimulatorDialog'
import { useUi } from '../ui/uiStore'
import { useBatch } from '../engine/batchStore'
import { useEm } from '../engine/emStore'
import { useLibrary } from '../engine/libraryStore'

export interface UnsavedWork { label: string; save: () => { ok: true } | { ok: false; error: string }; discard: () => void }

/** The Control Studio item that has unsaved changes right now (phase class, control module class or equipment module class). */
export function unsavedStudioWork(): UnsavedWork | null {
  const ui = useUi.getState()
  if (ui.studioPhase && useBatch.getState().phaseDrafts[ui.studioPhase]) {
    const name = ui.studioPhase
    return { label: `phase class ${name}`, save: () => useBatch.getState().savePhaseClass(name), discard: () => { useBatch.getState().discardPhaseDraft(name) } }
  }
  if (ui.studioEm && !ui.studioEm.instance && useEm.getState().drafts[ui.studioEm.className]) {
    const name = ui.studioEm.className
    return { label: `equipment module class ${name}`, save: () => useEm.getState().saveClass(name), discard: () => useEm.getState().discardDraft(name) }
  }
  if (ui.studioClass && useLibrary.getState().drafts[ui.studioClass]) {
    const name = ui.studioClass
    return { label: `class ${name}`, save: () => useLibrary.getState().saveClass(name), discard: () => useLibrary.getState().discardDraft(name) }
  }
  return null
}

interface ReminderState { pending: (UnsavedWork & { resolve: (close: boolean) => void }) | null }
export const useSaveReminder = create<ReminderState>(() => ({ pending: null }))


export function confirmCloseStudio(): Promise<boolean> {
  const work = unsavedStudioWork()
  if (!work) return Promise.resolve(true)
  if (useSaveReminder.getState().pending) return Promise.resolve(false)
  return new Promise(resolve => useSaveReminder.setState({
    pending: { ...work, resolve: close => { useSaveReminder.setState({ pending: null }); resolve(close) } }
  }))
}

export function SaveReminderHost(): JSX.Element | null {
  const pending = useSaveReminder(s => s.pending)
  // Re-render when any draft or the open Control Studio item changes, so saving (Ctrl+S) dismisses the reminder.
  useBatch(s => s.phaseDrafts); useEm(s => s.drafts); useLibrary(s => s.drafts)
  useUi(s => s.studioPhase); useUi(s => s.studioClass); useUi(s => s.studioEm)
  const saved = !!pending && unsavedStudioWork() === null
  useEffect(() => { if (saved) pending?.resolve(false) }, [saved, pending])
  if (!pending || saved) return null
  return <SimulatorDialog className="module-download-dialog dvd app-notice save-reminder" label="Control Studio" onClose={() => pending.resolve(false)}>
    <p data-save-reminder style={{ whiteSpace: 'pre-wrap', maxWidth: 520, margin: '0 0 6px' }}>
      Save changes to {pending.label}?
    </p>
    <div className="lib-dlg-buttons" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
      <button type="button" className="tbtn sm" autoFocus onClick={() => {
        const result = pending.save()
        if (!result.ok) { window.alert(result.error); return }
        pending.resolve(true)
      }}>Save</button>
      <button type="button" className="tbtn sm" onClick={() => { pending.discard(); pending.resolve(true) }}>Discard</button>
      <button type="button" className="tbtn sm" onClick={() => pending.resolve(false)}>Cancel</button>
    </div>
  </SimulatorDialog>
}
