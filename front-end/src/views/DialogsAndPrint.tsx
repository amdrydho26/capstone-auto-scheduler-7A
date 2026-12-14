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

export function CrudDialog() {
  return (
    <div id="crudModal" className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="crudModalTitle">
      <div className="modal-card">
        <div className="modal-header">
          <h3 id="crudModalTitle">Kelola Data</h3>
          <button className="modal-close" id="btnCloseCrudModal" type="button" aria-label="Tutup">&times;</button>
        </div>
        <div className="modal-body">
          <form id="crudModalForm">
            <div id="crudModalFields"></div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px' }}>
              <button type="button" className="btn btn-outline btn-sm" id="btnCancelCrudModal">Batal</button>
              <button type="submit" className="btn btn-primary btn-sm" id="btnSaveCrudModal">Simpan</button>
            </div>
          </form>
        </div>
      </div>
    </div>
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
          <div className="print-kop-addr">Jalan Kaharuddin Nasution No. 113 P. Marpoyan Pekanbaru Riau Indonesia – Kode Pos: 28284</div>
          <div className="print-kop-addr">Telp. +62 761 674674 Fax. +62 761 674834 Website : eng.uir.ac.id Email : fakultas_teknik@uir.ac.id</div>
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

      <div className="print-signature-block">
        <div className="print-sig-col">
          <div>Mengetahui</div>
          <div>Wakil Dekan I</div>
          <div className="print-sig-space"></div>
          <div className="print-sig-name">Dr. Ira Herawati, S.T., M.T</div>
        </div>
        <div className="print-sig-col">
          <div id="printDateLine">Pekanbaru, 6 Agustus 2026</div>
          <div>Ketua Program Studi</div>
          <div className="print-sig-space"></div>
          <div className="print-sig-name">Dr. Ir. Des Suryani, M.Sc</div>
        </div>
      </div>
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
            <label htmlFor="importSource">Sumber workspace
              <select id="importSource" className="select-control"></select>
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
        <div className="import-results"><div id="importChoices"></div><p id="importEmpty" className="audit-description" hidden></p></div>
        <div className="import-footer"><p id="importSelectionCount" className="audit-description" aria-live="polite"></p><button type="submit" id="importSubmit" className="btn btn-primary" disabled>Impor Terpilih</button></div>
      </form>
    </dialog>
  )
}
