import type { MouseEventHandler, ReactNode } from 'react'
import type { WorkspaceInfo } from '../portalTypes'
import { DirectionIcon } from './PortalBrand'

export function Dashboard({ active, workspace, exportMenu, onNavigate }: { active: boolean; workspace: WorkspaceInfo | null; exportMenu: ReactNode; onNavigate: MouseEventHandler<HTMLButtonElement> }) {
  const created = workspace?.createdAt ? new Date(workspace.createdAt) : null
  return (
    <section id="view-dashboard" className={active ? "view-section active" : "view-section"} aria-labelledby="dashboardTitle">
      <div className="section-header-bar"><div><h2 id="dashboardTitle" tabIndex={-1}>Dashboard</h2><p>Ringkasan penyusunan dan hasil jadwal workspace ini.</p></div>{exportMenu}</div>
      <div id="dashboardNotice" className="card result-notice" role="status" hidden></div>
      <div id="dashboardSections" className="dashboard-sections" hidden>
        <section className="card dashboard-primary"><h3>Informasi Workspace</h3>
          <dl className="dashboard-facts">
            <div><dt>Nama</dt><dd>{workspace?.name}</dd></div>
            <div><dt>Jenis</dt><dd>Semester {workspace?.type}</dd></div>
            <div><dt>Tahun akademik</dt><dd>{workspace?.tahun_akademik}</dd></div>
            <div><dt>Tanggal dibuat</dt><dd>{created && Number.isFinite(created.getTime()) ? created.toLocaleDateString('id-ID', { dateStyle: 'long' }) : 'Tidak tercatat'}</dd></div>
          </dl>
        </section>
        <article className="card dashboard-primary">
          <div className="dashboard-row"><div><h3>Buat Jadwal</h3><p id="dashboardInputs"></p></div><button className="btn btn-primary" type="button" onClick={onNavigate} data-dashboard-tab="buat-jadwal">Buka Penyusunan <DirectionIcon /></button></div>
          <ol id="dashboardSteps" aria-label="Progres penyusunan jadwal"></ol>
        </article>
        <section className="card dashboard-primary">
          <div className="dashboard-row"><h3>Solving Terakhir</h3><button className="btn btn-outline" type="button" onClick={onNavigate} data-dashboard-tab="jadwal">Lihat Jadwal <DirectionIcon /></button></div>
          <div id="dashboardSolver" />
        </section>
        <section className="card dashboard-primary">
          <div className="dashboard-row"><div><h3>Metrik Model</h3><p>Arsip workbook, bukan hasil optimasi workspace aktif.</p></div><button className="btn btn-outline" type="button" onClick={onNavigate} data-dashboard-tab="ringkasan">Lihat Ringkasan <DirectionIcon /></button></div>
          <div id="dashboardModelMetrics" />
        </section>
      </div>
    </section>
  )
}
