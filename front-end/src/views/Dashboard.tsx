import type { MouseEventHandler, ReactNode } from 'react'
import type { WorkspaceInfo } from '../portalTypes'
import { DirectionIcon } from './PortalBrand'

export function Dashboard({ active, workspace, exportMenu, onNavigate }: { active: boolean; workspace: WorkspaceInfo | null; exportMenu: ReactNode; onNavigate: MouseEventHandler<HTMLButtonElement> }) {
  return (
    <section id="view-dashboard" className={active ? "view-section active" : "view-section"} aria-labelledby="dashboardTitle">
      <div className="section-header-bar"><div><h2 id="dashboardTitle" tabIndex={-1}>Dashboard</h2><p>Ringkasan penyusunan dan hasil jadwal workspace ini.</p></div>{exportMenu}</div>
      <div id="dashboardNotice" className="card result-notice" role="status" hidden></div>
      <div id="dashboardSections" className="dashboard-sections" hidden>
        <article className="workspace-overview"><h3>{workspace?.name}</h3><p>Semester {workspace?.type} · Tahun akademik {workspace?.tahun_akademik}</p></article>
        <article className="card dashboard-primary">
          <div className="dashboard-row"><div><h3>Buat Jadwal</h3><p id="dashboardInputs"></p></div><button className="btn btn-primary" type="button" onClick={onNavigate} data-dashboard-tab="buat-jadwal">Buka Penyusunan <DirectionIcon /></button></div>
          <ol id="dashboardSteps" aria-label="Progres penyusunan jadwal"></ol>
        </article>
        <div className="dashboard-review">
          <article className="dashboard-row"><div><h3>Hasil Jadwal</h3><p id="dashboardSchedule"></p></div><button className="btn btn-outline" type="button" onClick={onNavigate} data-dashboard-tab="jadwal">Lihat Jadwal <DirectionIcon /></button></article>
          <article className="dashboard-row"><div><h3>Ringkasan Hasil</h3><p id="dashboardAudit"></p></div><button className="btn btn-outline" type="button" onClick={onNavigate} data-dashboard-tab="ringkasan">Lihat Pemeriksaan <DirectionIcon /></button></article>
        </div>
      </div>
    </section>
  )
}
