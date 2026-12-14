import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { mountPortal } from './portalController.js'
import type { PortalChrome, PortalController, Tab } from './portalTypes'
import { Dashboard } from './views/Dashboard'
import { CrudDialog, DeleteDialog, ImportDialog, OfficialPrint, SessionDetails } from './views/DialogsAndPrint'
import { Schedule } from './views/Schedule'
import { Summary } from './views/Summary'
import { ExportMenu, Sidebar } from './views/Sidebar'
import { Wizard } from './views/Wizard'
import { WorkspaceLanding } from './views/WorkspaceLanding'

const initial: PortalChrome = {
  workspace: null, workspaces: [], landingStatus: 'loading', active: 'dashboard', canExport: false, updatedAt: null,
}

export default function App() {
  const root = useRef<HTMLDivElement>(null)
  const portal = useRef<PortalController | null>(null)
  const pendingFocus = useRef<string | null>(null)
  const [chrome, setChrome] = useState(initial)

  useEffect(() => {
    if (!root.current) return
    const controller = mountPortal(root.current, (view, focus) => {
      if (focus) pendingFocus.current = focus
      setChrome(view)
    })
    portal.current = controller
    return () => {
      controller.dispose()
      portal.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    window.scrollTo(0, 0)
    root.current?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true })
  }, [chrome])

  const navigate = (tab: Tab) => portal.current?.switchTab(tab)
  const opening = Boolean(chrome.workspace) && chrome.landingStatus === 'loading' && chrome.active === 'dashboard'
  const exportMenu = <ExportMenu canExport={chrome.canExport} exportSchedule={(format) => portal.current?.exportSchedule(format)} />

  return (
    <div ref={root}>
      <WorkspaceLanding hidden={Boolean(chrome.workspace)} workspaces={chrome.workspaces} status={chrome.landingStatus}
        onOpen={(id) => portal.current?.enterWorkspace(id)} onDelete={(id) => portal.current?.deleteWorkspace(id)}
        onNew={() => portal.current?.openNewWorkspace()} onReload={() => portal.current?.reload()} />
      <div className={`app-shell${chrome.canExport ? ' has-printable-schedule' : ''}`} id="appShellContainer" hidden={!chrome.workspace}>
        <Sidebar key={chrome.workspace?.id ?? 'landing'} {...chrome} navigate={navigate}
          exit={() => portal.current?.exitWorkspace()} notify={(message) => portal.current?.notify(message)} />
        <div className="app-main-area">
          <main className={`main-content ${chrome.active === 'dashboard' || chrome.active === 'buat-jadwal' ? 'fixed-workspace-view' : ''}`} aria-busy={opening}>
            <div className="container">
              <Dashboard active={chrome.active === 'dashboard'} workspace={chrome.workspace} exportMenu={chrome.active === 'dashboard' && exportMenu} onNavigate={(event) => navigate(event.currentTarget.dataset.dashboardTab as Tab)} />
              <Schedule active={chrome.active === 'jadwal'} exportMenu={chrome.active === 'jadwal' && exportMenu} />
              <Wizard active={chrome.active === 'buat-jadwal'} />
              <Summary active={chrome.active === 'ringkasan'} />
            </div>
          </main>
          <SessionDetails />
        </div>
      </div>
      <CrudDialog />
      <DeleteDialog />
      <div id="toastContainer" className="toast-container" aria-live="polite" />
      <OfficialPrint />
      <ImportDialog />
    </div>
  )
}