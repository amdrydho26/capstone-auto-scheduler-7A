import { useEffect, useRef, useState } from 'react'
import type { PortalChrome, Tab, ExportFormat } from '../portalTypes'
import { PortalBrand } from './PortalBrand'

export function ExportMenu({ canExport, exportSchedule }: { canExport: boolean; exportSchedule: (format: ExportFormat) => void }) {
  const [exportOpen, setExportOpen] = useState(false)
  const exportWrap = useRef<HTMLDivElement>(null)
  const exportTrigger = useRef<HTMLButtonElement>(null)

  function selectExport(format: ExportFormat) {
    setExportOpen(false)
    exportTrigger.current?.focus()
    exportSchedule(format)
  }

  useEffect(() => {
    if (!exportOpen || !canExport) return
    function onClick(event: MouseEvent) {
      if (event.target instanceof Node && !exportWrap.current?.contains(event.target)) setExportOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setExportOpen(false)
        exportTrigger.current?.focus()
      }
    }
    document.addEventListener('click', onClick)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [exportOpen, canExport])

    return (
          <div className="export-menu-wrap" id="exportMenuWrap" ref={exportWrap}>
            <button type="button" className="btn-export-trigger" id="btnExportMenuToggle" ref={exportTrigger}
              aria-label="Menu Ekspor dan Cetak Jadwal" aria-expanded={exportOpen && canExport} aria-controls="exportDropdownMenu" onClick={() => setExportOpen(!exportOpen)} disabled={!canExport} title={canExport ? 'Ekspor & Cetak' : 'Belum ada jadwal untuk diekspor'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Ekspor</span>
            </button>
            <div className={exportOpen && canExport ? "export-dropdown open" : "export-dropdown"} id="exportDropdownMenu" inert={!exportOpen || !canExport}>
              <div className="export-dropdown-title">Ekspor &amp; Cetak</div>
              <button className="export-dropdown-item" id="btnDownloadExcelTop" onClick={() => selectExport('excel')} type="button">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="8" y1="13" x2="16" y2="13" />
                  <line x1="8" y1="17" x2="16" y2="17" />
                </svg>
                <span>Unduh Excel (.xlsx)</span>
              </button>
              <button className="export-dropdown-item" id="btnDownloadPdfTop" onClick={() => selectExport('pdf')} type="button">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="12" y1="18" x2="12" y2="12" />
                  <polyline points="9 15 12 18 15 15" />
                </svg>
                <span>Unduh PDF Resmi (.pdf)</span>
              </button>
              <div className="export-dropdown-divider"></div>
              <button className="export-dropdown-item" id="btnPrintTop" onClick={() => selectExport('print')} type="button">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 6 2 18 2 18 9" />
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect x="6" y="14" width="12" height="8" />
                </svg>
                <span>Cetak Jadwal</span>
              </button>
            </div>
          </div>
  )
}

export function Sidebar({ workspace, active, navigate, exit, notify }: Pick<PortalChrome, 'workspace' | 'active'> & {
  navigate: (tab: Tab) => void; exit: () => void; notify: (message: string) => void
}) {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  const themeLabel = dark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'
  function toggleTheme() {
    const next = !dark
    setDark(next)
    if (next) document.documentElement.dataset.theme = 'dark'
    else document.documentElement.dataset.theme = 'light'
    try { localStorage.setItem('sri_theme_mode', next ? 'dark' : 'light') } catch { /* Tema tetap berlaku untuk halaman ini. */ }
    notify(next ? 'Mode Gelap diaktifkan' : 'Mode Terang diaktifkan')
  }

  return (
    <aside className="workspace-sidebar" aria-label="Sidebar SIPMA">
      <button type="button" className="campus-brand" aria-label="SIPMA — Dashboard" onClick={() => navigate('dashboard')}><PortalBrand /></button>
        <nav className="campus-nav" aria-label="Menu utama workspace">
          <button className={active === "dashboard" ? "nav-tab active" : "nav-tab"} aria-current={active === "dashboard" ? "page" : undefined} onClick={() => { navigate("dashboard") }} data-tab="dashboard" type="button" aria-controls="view-dashboard">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
            <span>Dashboard</span>
          </button>
          <button className={active === "buat-jadwal" ? "nav-tab active" : "nav-tab"} aria-current={active === "buat-jadwal" ? "page" : undefined} onClick={() => { navigate("buat-jadwal") }} data-tab="buat-jadwal" type="button" aria-controls="view-buat-jadwal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
              <circle cx="12" cy="12" r="9" /><path d="M12 8v8m-4-4h8" />
            </svg>
            <span>Buat Jadwal</span>
          </button>
          <button className={active === "jadwal" ? "nav-tab active" : "nav-tab"} aria-current={active === "jadwal" ? "page" : undefined} onClick={() => { navigate("jadwal") }} data-tab="jadwal" type="button" aria-controls="view-jadwal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4m-5 4h18" />
            </svg>
            <span>Hasil Jadwal</span>
          </button>
          <button className={active === "ringkasan" ? "nav-tab active" : "nav-tab"} aria-label="Ringkasan Hasil" aria-current={active === "ringkasan" ? "page" : undefined} onClick={() => { navigate("ringkasan") }} data-tab="ringkasan" type="button" aria-controls="view-ringkasan">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
              <path d="M4 4v16h16M8 16v-4m5 4V8m5 8V5" />
            </svg>
            <span>Ringkasan<span className="nav-label-extra"> Hasil</span></span>
          </button>
        </nav>
      <div className="sidebar-context">
        <div id="sidebarAlerts" aria-live="polite" aria-label="Notifikasi workspace" />
        <div className="workspace-identity"><strong title={workspace?.name}>{workspace?.name}</strong><span>{workspace && 'Semester ' + workspace.type + ' · ' + workspace.tahun_akademik}</span></div>
        <div className="topbar-actions">
          <button type="button" className="btn-icon btn-theme-toggle" id="btnThemeToggle"
            aria-label={themeLabel} title={themeLabel} onClick={toggleTheme}>
            <svg className="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="5" />
              <line x1="12" y1="1" x2="12" y2="3" />
              <line x1="12" y1="21" x2="12" y2="23" />
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
              <line x1="1" y1="12" x2="3" y2="12" />
              <line x1="21" y1="12" x2="23" y2="12" />
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
            </svg>
            <svg className="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          </button>
          <button type="button" className="btn btn-outline btn-sm topbar-exit" id="btnBackToWorkspaceLanding" onClick={exit} aria-label="Keluar dari Workspace" title="Keluar dari Workspace">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M10 3H4v18h6m-2-9h12m-4-4 4 4-4 4" />
            </svg>
            <span>Keluar</span>
          </button>
        </div>

      </div>
    </aside>
  )
}
