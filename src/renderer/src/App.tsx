import { FieldbusDialogHost } from './components/FieldbusUi'
import { SerialDialogHost } from './components/SerialExplorerUi'
import { BatchDialogHost } from './components/BatchDialogs'
import { ExecutiveDialogHost } from './components/ExecutiveUi'
import { VcDialogHost } from './components/VersionControlUi'
import { HistorianDialogHost } from './components/HistorianUi'
import { CampaignDialogHost } from './components/CampaignUi'
import { HistorianAdminDisplay, BatchHistoryViewDisplay } from './displays/HistorianDisplays'
import { CampaignManagerDisplay } from './displays/CampaignDisplay'
import { NoticeHost } from './components/AppNotices'
import { SaveReminderHost } from './components/StudioSaveReminder'
import { BatchHelpDisplay, BatchWindows } from './components/BatchFaceplates'
import { RecipeStudioDisplay } from './displays/RecipeStudioDisplay'
import { BoiDisplay, BatchListViewDisplay, UnacknowledgedPrDisplay } from './displays/BoiDisplay'
import { BatchManagerDisplay } from './displays/BatchManagerDisplay'
import { useEffect, useRef } from 'react'
import { useStore } from './engine/store'
import { useUi } from './ui/uiStore'
import { compareAlarmRank } from './utils/format'
import { AlarmBanner } from './components/AlarmBanner'
import { TopBar } from './components/TopBar'
import { NavSidebar } from './components/NavSidebar'
import { StatusBar } from './components/StatusBar'
import { FlexLockOverlay } from './components/FlexLockOverlay'
import { SignatureDialog } from './components/SignatureDialog'
import './engine/eventChronicle'
import './engine/licensing'
import { AccessDeniedToast } from './components/AccessDeniedToast'
import { AlarmAudio } from './components/AlarmAudio'
import { FaceplateHost } from './faceplates/FaceplateHost'
import { OverviewDisplay, SpatialProcessDisplay } from './displays/OverviewDisplay'
import { PhotoPlantDisplay } from './displays/PhotoPlantDisplay'
import { AreaDisplay } from './displays/AreaDisplay'
import { AlarmSummary } from './displays/AlarmSummary'
import { EventJournalDisplay } from './displays/EventJournalDisplay'
import { TrendDisplay } from './displays/TrendDisplay'
import { AppWindows } from './components/AppWindows'
import { useWindows } from './ui/windowStore'
import { BatchDisplay } from './displays/BatchDisplay'
import { SfcDisplay } from './displays/SfcDisplay'
import { DisplayBuilder } from './displays/DisplayBuilder'
import { WorkshopsDisplay } from './displays/WorkshopsDisplay'
import { UserManagerDisplay } from './displays/UserManagerDisplay'
import { SystemPreferencesDisplay } from './displays/SystemPreferencesDisplay'
import { ApplicationsDisplay } from './displays/ApplicationsDisplay'
import { PhysicalNetworkDisplay } from './displays/PhysicalNetworkDisplay'

export function App(): JSX.Element {
  const tick = useStore((s) => s.tick)
  const display = useWindows(s => s.base)
  const navigationOpen = useUi((s) => s.navigationOpen)
  const processViewRevision = useUi((s) => s.processViewRevision)
  const last = useRef<number>(performance.now())

  // Fixed-rate simulation loop (~10 Hz) decoupled from render.
  useEffect(() => {
    let raf = 0
    let acc = 0
    const STEP = 0.1 // seconds
    const loop = (now: number): void => {
      const dt = Math.min(0.5, (now - last.current) / 1000)
      last.current = now
      acc += dt
      while (acc >= STEP) {
        tick(STEP)
        acc -= STEP
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [tick])

  // Operator console hotkeys: F8 Silence Horn, F9 Acknowledge top alarm.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'F8') {
        e.preventDefault()
        useStore.getState().silenceHorn()
      } else if (e.key === 'F9') {
        e.preventDefault()
        const top = [...useStore.getState().alarms].sort(compareAlarmRank)[0]
        if (top) useStore.getState().ackAlarm(top.id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="app-shell">
      <TopBar />
      <div className="app-body">
        {navigationOpen && <NavSidebar />}
        <div className="main-area">
          {display === 'overview' && <OverviewDisplay key={processViewRevision} />}
          {display === 'plant-map' && <SpatialProcessDisplay key={processViewRevision} />}
          {display === 'photo-overview' && <PhotoPlantDisplay view="overview" />}
          {display === 'photo-n3' && <PhotoPlantDisplay view="n3" />}
          {display === 'photo-n1' && <PhotoPlantDisplay view="n1" />}
          {display === 'photo-n1bp' && <PhotoPlantDisplay view="n1bp" />}
          {display === 'photo-still' && <PhotoPlantDisplay view="still" />}
          {display === 'feed' && <AreaDisplay key={`feed-${processViewRevision}`} area="FEED" />}
          {display === 'reactor' && <AreaDisplay key={`reactor-${processViewRevision}`} area="REACTOR" />}
          {display === 'product' && <AreaDisplay key={`product-${processViewRevision}`} area="PRODUCT" />}
          {display === 'wfi' && <AreaDisplay key={`wfi-${processViewRevision}`} area="WFI" />}
          {display === 'autoclave' && <AreaDisplay key={`autoclave-${processViewRevision}`} area="AUTOCLAVE" />}
          {display === 'lyo' && <AreaDisplay key={`lyo-${processViewRevision}`} area="LYO" />}
          {display === 'cip' && <AreaDisplay key={`cip-${processViewRevision}`} area="CIP" />}
          {display === 'tcu' && <AreaDisplay key={`tcu-${processViewRevision}`} area="TCU" />}
          {display === 'pwaste' && <AreaDisplay key={`pwaste-${processViewRevision}`} area="PWASTE" />}
          {display === 'alarms' && <AlarmSummary />}
          {display === 'journal' && <EventJournalDisplay />}
          {display === 'trend' && <TrendDisplay />}
          {display === 'batchhelp' && <BatchHelpDisplay />}
          {display === 'recipestudio' && <RecipeStudioDisplay />}
          {display === 'boi' && <BoiDisplay />}
          {display === 'batchmgr' && <BatchManagerDisplay />}
          {display === 'batchlist' && <BatchListViewDisplay />}
          {display === 'unackprompts' && <UnacknowledgedPrDisplay />}
          {display === 'histadmin' && <HistorianAdminDisplay />}
          {display === 'histview' && <BatchHistoryViewDisplay />}
          {display === 'campaigns' && <CampaignManagerDisplay />}
          {display === 'batch' && <BatchDisplay />}
          {display === 'sfc' && <SfcDisplay />}
          {display === 'builder' && <DisplayBuilder />}
          {display === 'workshops' && <WorkshopsDisplay />}
          {display === 'users' && <UserManagerDisplay />}
          {display === 'system' && <SystemPreferencesDisplay />}
          {display === 'applications' && <ApplicationsDisplay />}
          {display === 'hardware' && <PhysicalNetworkDisplay />}
          <AppWindows />
        </div>
      </div>
      <AlarmBanner />
      <StatusBar />
      <FaceplateHost />
      <BatchWindows />
      <FieldbusDialogHost />
      <SerialDialogHost />
      <BatchDialogHost />
      <ExecutiveDialogHost />
      <VcDialogHost />
      <HistorianDialogHost />
      <CampaignDialogHost />
      <NoticeHost />
      <SaveReminderHost />
      <AccessDeniedToast />
      <FlexLockOverlay />
      <SignatureDialog />
      <AlarmAudio />
    </div>
  )
}
