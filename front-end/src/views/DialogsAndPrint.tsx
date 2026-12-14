import logo from '../assets/logo_uir.png'


export function SessionDetails() {
  return (
    <div id="sessionModal" className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modalCourseTitle">
      <div className="modal-card">
        <div className="modal-header">
          <h3 id="modalCourseTitle">Detail Sesi Perkuliahan</h3>
          <button className="modal-close" id="btnCloseModal" type="button" aria-label="Tutup">&times;</button>
        </div>
        <div className="modal-body">
          <div id="modalDetailBody" className="detail-kv-list"></div>
        </div>
      </div>
    </div>
  )
}

export function DeleteDialog() {
  return (
    <dialog id="deleteDialog" className="modal-card workspace-import" aria-labelledby="deleteTitle" aria-describedby="deleteWarning">
      <div className="modal-header"><h3 id="deleteTitle" /></div>
      <form id="deleteForm" className="modal-body">
        <p id="deleteWarning" />
        <div id="deleteNameWrap" className="form-group" hidden>
          <label htmlFor="deleteName">Ketik nama workspace untuk mengonfirmasi</label>
          <input id="deleteName" className="input-control" autoComplete="off" />
        </div>
        <p id="deleteError" role="alert" />
        <div className="confirm-actions">
          <button type="button" className="btn btn-outline" id="deleteCancel" autoFocus>Batal</button>
          <button type="submit" id="deleteSubmit" className="btn btn-danger">Hapus</button>
        </div>
      </form>
    </dialog>
  )
}

export function CrudDialog() {
  return (
    <dialog id="crudModal" className="modal-card workspace-import" aria-labelledby="crudModalTitle">
        <div className="modal-header">
          <h3 id="crudModalTitle">Kelola Data</h3>
          <button className="modal-close" id="btnCloseCrudModal" type="button" aria-label="Tutup">&times;</button>
        </div>
        <div className="modal-body">
          <form id="crudModalForm">
            <div id="crudModalFields"></div>
            <p id="crudError" role="alert" />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px' }}>
              <button type="button" className="btn btn-outline btn-sm" id="btnCancelCrudModal">Batal</button>
              <button type="submit" className="btn btn-primary btn-sm" id="btnSaveCrudModal">Simpan</button>
            </div>
          </form>
        </div>
    </dialog>
  )
}

export function OfficialPrint() {
  return (
    <section id="officialPrintView" className="official-print-view" aria-hidden="true">
      <div className="print-kop-header">
        <img src={logo} alt="Logo Universitas Islam Riau" className="print-kop-logo" />
        <div className="print-kop-text">
          <div className="print-kop-univ">UNIVERSITAS ISLAM RIAU</div>
          <div className="print-kop-fak">FAKULTAS TEKNIK</div>
          <div className="print-kop-prodi">PROGRAM STUDI TEKNIK INFORMATIKA</div>
        </div>
        <div className="print-kop-spacer"></div>
      </div>
      <div className="print-kop-rule-thick"></div>
      <div className="print-kop-rule-thin"></div>

      <table className="official-print-table">
        <thead>
          <tr>
            <th className="col-hari">Hari</th>
            <th className="col-jam">Jam</th>
            <th className="col-jenis">Jenis Pertemuan</th>
            <th className="col-mk">Matakuliah</th>
            <th className="col-kelas">Kelas</th>
            <th className="col-ruangan">Ruangan</th>
            <th className="col-dosen">Dosen</th>
          </tr>
        </thead>
        <tbody id="officialPrintTableBody"></tbody>
      </table>

    </section>
  )
}

export function ImportDialog() {
  return (
    <dialog id="workspaceImportDialog" className="modal-card workspace-import" aria-labelledby="importTitle">
      <div className="modal-header"><h3 id="importTitle">Impor Data</h3><button type="button" className="modal-close" id="importClose" aria-label="Tutup">&times;</button></div>
      <form id="workspaceImportForm" className="modal-body">
        <div className="import-controls">
          <div id="importAssignmentFilters" className="import-filters" hidden>
            <label htmlFor="importSource">Sumber
              <select id="importSource" className="select-control" aria-label="Sumber workspace"></select>
            </label>
            <label htmlFor="importSemester">Semester
              <select id="importSemester" className="select-control"></select>
            </label>
          </div>
          <div className="import-toolbar">
            <input type="search" id="importSearch" className="input-control" aria-label="Cari data impor" placeholder="Cari data…" />
            <button type="button" id="importSelectAll" className="btn btn-outline">Pilih Semua</button>
          </div>
        </div>
        <div className="import-results"><div id="importChoices"></div><div className="wizard-empty-message" id="importEmpty" hidden>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 13l3-7h10l3 7v5H4zm0 0h5l1 2h4l1-2h5" /></svg>
          <p id="importEmptyText" className="audit-description" />
        </div></div>
        <div className="import-footer"><p id="importSelectionCount" className="audit-description" aria-live="polite"></p><button type="submit" id="importSubmit" className="btn btn-primary" disabled>Impor Terpilih</button></div>
      </form>
    </dialog>
  )
}
