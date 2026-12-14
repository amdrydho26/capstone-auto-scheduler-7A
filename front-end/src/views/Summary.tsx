export function Summary({ active }: { active: boolean }) {
  return (
    <section id="view-ringkasan" className={active ? "view-section active" : "view-section"} aria-labelledby="resultsSummaryTitle">
      <div className="section-header-bar">
        <div>
          <h2 id="resultsSummaryTitle" tabIndex={-1}>Ringkasan Hasil</h2>
          <p id="resultsSummarySubtitle">Statistik dan pemeriksaan aturan untuk seluruh jadwal di workspace ini.</p>
        </div>
      </div>
      <div id="resultsSummaryNotice" className="empty-state-box" aria-live="polite"></div>
      <div id="scheduleStatsPanel" className="card" hidden>
        <div className="card-header">
          <h3 className="card-title">Statistik Jadwal</h3>
          <span id="statsSolverBadge" className="badge badge-teori"></span>
        </div>
        <div className="card-body">
          <div id="scheduleStatsGrid" className="gen-summary-grid"></div>
        </div>
      </div>
      <div id="scheduleSummaryData" className="summary-data" hidden></div>
      <div id="scheduleAuditPanel" className="card" hidden>
        <div className="card-header">
          <h3 className="card-title">Pemeriksaan Aturan Wajib</h3>
          <span id="auditStatus" className="badge"></span>
        </div>
        <div className="card-body"><p id="auditDescription" className="audit-description"></p></div>
        <div className="table-responsive">
          <table className="campus-table">
            <thead><tr><th scope="col">Aturan</th><th scope="col">Status</th><th scope="col">Temuan</th></tr></thead>
            <tbody id="scheduleAuditBreakdown"></tbody>
          </table>
        </div>
      </div>
      <section className="card">
        <div className="card-header"><h3 className="card-title">Workbook Keluaran Model</h3></div>
        <div className="card-body"><p className="audit-description">Arsip dari pemodelan Excel mandiri, terpisah dari hasil jadwal aktif.</p>
          <button type="button" id="openModelWorkbook" className="btn btn-outline">Lihat Isi Workbook</button>
          <div id="modelWorkbook" aria-live="polite"></div>
        </div>
      </section>
      <dialog id="auditFindingsDialog" className="modal-card workspace-import" aria-labelledby="auditFindingsTitle">
        <div className="modal-header"><h3 id="auditFindingsTitle"></h3><form method="dialog"><button type="submit" className="modal-close" aria-label="Tutup temuan">&times;</button></form></div>
        <div id="auditFindingsBody" className="modal-body"></div>
      </dialog>
    </section>
  )
}
