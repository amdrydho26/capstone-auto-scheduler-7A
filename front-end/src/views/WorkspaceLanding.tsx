import type { PortalChrome } from '../portalTypes'
import { DirectionIcon, PortalBrand } from './PortalBrand'

interface Props {
  hidden: boolean
  workspaces: PortalChrome['workspaces']
  status: PortalChrome['landingStatus']
  onOpen: (id: string) => void
  onDelete: (id: string) => void
  onNew: () => void
  onReload: () => void
}

function CalendarArtwork() {
  return (
    <svg className="landing-art" viewBox="0 0 400 252" fill="none" aria-hidden="true">
      <rect x="24" y="20" width="352" height="212" rx="12" className="art-base" />
      <path className="art-grid" d="M24 62h352M24 104h352M24 146h352M24 188h352M94 62v170m71-170v170m70-170v170m71-170v170" />
      <path className="art-label" d="M44 41h66m40 0h29m11 0h24m102 0h12m9 0h17" />
      <rect className="art-block" x="35" y="72" width="48" height="54" rx="5" />
      <rect className="art-block" x="105" y="152" width="49" height="49" rx="5" />
      <rect className="art-block" x="246" y="115" width="49" height="64" rx="5" />
      <rect className="art-block" x="317" y="72" width="48" height="26" rx="5" />
      <rect className="art-block" x="317" y="193" width="48" height="28" rx="5" />
      <g className="art-selection"><rect x="176" y="114" width="48" height="66" rx="5" /><path d="m192 147 6 6 11-12" /></g>
    </svg>
  )
}

export function WorkspaceLanding({ hidden, workspaces, status, onOpen, onDelete, onNew, onReload }: Props) {
  return (
    <main id="workspaceLandingView" className="portal-landing" hidden={hidden} aria-labelledby="workspaceLandingTitle">
      <div className="landing-inner">
        <header className="landing-brandbar">
          <div className="campus-brand"><PortalBrand /></div>
          <span>Universitas Islam Riau</span>
        </header>
        <div className="landing-hero">
          <div className="landing-hero-copy">
            <h1 id="workspaceLandingTitle" tabIndex={-1}>Penjadwalan<br />perkuliahan</h1>
            <p>Pilih workspace untuk melanjutkan penyusunan jadwal, atau buat workspace baru untuk semester Ganjil atau Genap.</p>
            <button type="button" className="btn btn-primary" id="btnLandingNewWorkspace" onClick={onNew} disabled={status !== 'ready'}><DirectionIcon plus /> Buat Workspace Baru</button>
          </div>
          <CalendarArtwork />
        </div>
        <section className="landing-library" aria-labelledby="workspaceListTitle">
          <div className="landing-section-heading"><h2 id="workspaceListTitle">Daftar Workspace</h2>{workspaces.length > 0 && <span>{workspaces.length} workspace</span>}</div>
          <div id="workspaceLandingGrid" className="workspace-list" aria-live="polite">
          {status === 'loading' && workspaces.length === 0 && <p className="workspace-list-state">Memuat daftar workspace…</p>}
          {status === 'error' && (
            <div className="workspace-list-state">
              <span>Gagal memuat daftar workspace. Pastikan server aktif, lalu coba lagi.</span>
              <button type="button" className="btn btn-outline btn-sm" onClick={onReload}>Muat Ulang</button>
            </div>
          )}
          {status === 'ready' && workspaces.length === 0 && (
            <p className="workspace-list-state">Belum ada workspace. Buat workspace baru untuk mulai menyusun jadwal.</p>
          )}
          {workspaces.map((item) => (
            <article className="workspace-row" key={item.id}>
              <div className="workspace-row-title">
                <h3>{item.name}</h3>
                <span>Semester {item.type} · {item.tahun_akademik}</span>
                {item.importedFrom && <small>Impor dari {item.importedFrom}</small>}
              </div>
              <div className="workspace-row-meta"><span>{item.courses} mata kuliah</span><span>{item.schedule}</span></div>
              <div className="workspace-row-actions">
                <button type="button" className="btn btn-outline btn-sm btn-open-ws" data-ws-id={item.id} onClick={() => onOpen(item.id)} disabled={status !== 'ready'} aria-label={`Buka workspace ${item.name}`}>Buka Workspace <DirectionIcon /></button>
                <button type="button" className="btn-table-action danger btn-del-ws" data-ws-id={item.id} onClick={() => onDelete(item.id)} disabled={status !== 'ready'} aria-label={`Hapus workspace ${item.name}`}>Hapus</button>
              </div>
            </article>
          ))}
          </div>
        </section>
      </div>
    </main>
  )
}