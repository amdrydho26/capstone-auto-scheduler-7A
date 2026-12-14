function ImportButton({ kind, label }: { kind: string; label: string }) {
  return (
    <button type="button" className="btn btn-outline wizard-icon-button" data-import-kind={kind} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4" />
      </svg>
    </button>
  )
}

export function Wizard({ active }: { active: boolean }) {
  return (
    <section id="view-buat-jadwal" className={active ? "view-section active" : "view-section"} aria-labelledby="createScheduleTitle">
      <div className="section-header-bar wizard-heading">
        <div>
          <h2 id="createScheduleTitle" tabIndex={-1}>Buat Jadwal</h2>
          <p>Lengkapi setiap tahap untuk membuat jadwal pada periode workspace ini.</p>
        </div>
        <div id="wizardNavigation" className="wizard-heading-actions" hidden>
          <button type="button" className="btn btn-outline" id="wizardBack">Kembali</button>
          <button type="button" className="btn btn-primary" id="wizardNext">Lanjut</button>
        </div>
      </div>

      <div id="wizardLoadNotice" className="card result-notice" role="status">
        <p id="wizDatasetStatus">Memuat data penyusunan…</p>
        <button type="button" id="btnRetryWorkspaceData" className="btn btn-outline btn-sm" hidden>Muat Ulang Data</button>
      </div>

      {/* Active Wizard Area */}
      <div id="wizardBodyWrap" style={{ display: 'none' }}>
        <div className="wizard-stepper-card">
          <div className="wizard-stepper" id="wizardStepper" role="group" aria-label="Tahapan Penyusunan Jadwal">
            <button type="button" className="wizard-step active" data-step="1" id="wizStepBtn1">
              <span className="wiz-num">1</span>
              <span className="wiz-meta">
                <strong>Mata Kuliah</strong>
                <small id="wizStepCount1">Kurikulum MK</small>
              </span>
            </button>
            <button type="button" className="wizard-step locked" data-step="2" id="wizStepBtn2" disabled aria-disabled="true">
              <span className="wiz-num">2</span>
              <span className="wiz-meta">
                <strong>Ruangan &amp; Lab</strong>
                <small id="wizStepCount2">Master Ruangan</small>
              </span>
            </button>
            <button type="button" className="wizard-step locked" data-step="3" id="wizStepBtn3" disabled aria-disabled="true">
              <span className="wiz-num">3</span>
              <span className="wiz-meta">
                <strong>Penugasan</strong>
                <small id="wizStepCount3">MK &amp; Dosen Kelas</small>
              </span>
            </button>
            <button type="button" className="wizard-step locked" data-step="4" id="wizStepBtn4" disabled aria-disabled="true">
              <span className="wiz-num">4</span>
              <span className="wiz-meta">
                <strong>Blokir Ruangan</strong>
                <small id="wizStepCount4">Ruang Bersama</small>
              </span>
            </button>
            <button type="button" className="wizard-step locked" data-step="5" id="wizStepBtn5" disabled aria-disabled="true">
              <span className="wiz-num">5</span>
              <span className="wiz-meta">
                <strong>Dosen Berhalangan</strong>
                <small id="wizStepCount5">Jadwal Berhalangan</small>
              </span>
            </button>
            <button type="button" className="wizard-step locked" data-step="6" id="wizStepBtn6" disabled aria-disabled="true">
              <span className="wiz-num">6</span>
              <span className="wiz-meta">
                <strong>Generate</strong>
                <small>Simpan ke Workspace</small>
              </span>
            </button>
          </div>
        </div>

        {/* MASTER KURIKULUM MATA KULIAH */}
        <div className="wizard-panel active" id="wizardStepPanel1">
          <div className="card">
            <div className="card-header">
              <div className="wizard-card-label">
                <h3 className="card-title">Mata Kuliah</h3>
                <span id="s1BadgeCount" className="wizard-card-count">0 Mata Kuliah</span>
              </div>
              <input type="search" id="s1CourseSearch" className="input-control wizard-table-search" aria-label="Cari mata kuliah" placeholder="Cari kode atau nama MK..." />
            </div>
            <div className="table-responsive">
              <table className="campus-table">
                <thead>
                  <tr>
                    <th>Kode MK</th>
                    <th>Nama Mata Kuliah</th>
                    <th>SKS (T/P/Total)</th>
                    <th>Tipe &amp; Kategori</th>
                    <th>Rumpun Peminatan</th>
                    <th>Prasyarat</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody id="s1CourseTableBody"></tbody>
              </table>
            </div>
          </div>

          <div className="card wizard-edit-card">
            <div className="card-header">
              <h3 className="card-title">Input Data Mata Kuliah (Kurikulum)</h3>
               <ImportButton kind="courses" label="Impor Mata Kuliah" />
            </div>
            <div className="card-body">
              <form id="step1CourseForm" className="crud-form-grid">
                <input type="hidden" id="s1EditingKode" defaultValue="" />
                <div className="form-group">
                  <label htmlFor="s1KodeMk">Kode MK</label>
                  <input type="text" id="s1KodeMk" className="input-control" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s1NamaMk">Nama Mata Kuliah</label>
                  <input type="text" id="s1NamaMk" className="input-control" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s1SksTeori">SKS Teori</label>
                  <input type="number" id="s1SksTeori" className="input-control" min="0" max="6" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s1SksPrak">SKS Praktikum</label>
                  <input type="number" id="s1SksPrak" className="input-control" min="0" max="6" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s1TotalSks">Total SKS</label>
                  <input type="number" id="s1TotalSks" className="input-control" min="1" max="8" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s1TipeMk">Tipe MK</label>
                  <select id="s1TipeMk" className="select-control" required defaultValue="">
                    <option value="" hidden></option>
                    <option value="Wajib">Wajib</option>
                    <option value="Pilihan">Pilihan</option>
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="s1Semester">Semester</label>
                  <select id="s1Semester" className="select-control" required>
                    <option value="1">1</option>
                    <option value="2">2</option>
                    <option value="3">3</option>
                    <option value="4">4</option>
                    <option value="5">5</option>
                    <option value="6">6</option>
                    <option value="7">7</option>
                    <option value="8">8</option>
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="s1NamaInggris">Nama Inggris (Opsional)</label>
                  <input type="text" id="s1NamaInggris" className="input-control" />
                </div>
                <div className="form-group">
                  <label htmlFor="s1KategoriKur">Kategori Kurikulum</label>
                  <select id="s1KategoriKur" className="select-control" defaultValue="">
                    <option value="" hidden></option>
                    <option value="MKPS">MKPS</option>
                    <option value="MK Pilihan">MK Pilihan</option>
                    <option value="MKWU">MKWU</option>
                    <option value="MKWK">MKWK</option>
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="s1Rumpun">Rumpun Peminatan</label>
                  <input type="text" id="s1Rumpun" className="input-control" list="rumpunPresets" />
                  <datalist id="rumpunPresets">
                    <option value="Inti Prodi"></option>
                    <option value="Artificial Intelligence"></option>
                    <option value="Network, Communication & Security"></option>
                    <option value="Platform-based Development"></option>
                    <option value="Umum & Keislaman"></option>
                  </datalist>
                </div>
                <div className="form-group">
                  <label htmlFor="s1Prasyarat">Prasyarat</label>
                  <input type="text" id="s1Prasyarat" className="input-control" />
                </div>
                <div className="crud-form-actions">
                  <button type="submit" className="btn btn-primary btn-sm" id="s1SubmitBtn">Tambah Mata Kuliah</button>
                  <button type="button" className="btn btn-outline btn-sm" id="s1CancelEditBtn" style={{ display: 'none' }}>Batal Edit</button>
                </div>
              </form>
            </div>
          </div>

        </div>

        {/* MASTER RUANGAN & LAB */}
        <div className="wizard-panel" id="wizardStepPanel2">
          <div className="card">
            <div className="card-header">
              <div className="wizard-card-label">
                <h3 className="card-title">Ruangan &amp; Lab</h3>
                <span id="s2BadgeCount" className="wizard-card-count">0 Ruangan</span>
              </div>
              <input type="search" id="s2RoomSearch" className="input-control wizard-table-search" aria-label="Cari ruangan" placeholder="Cari ruangan atau gedung..." />
            </div>
            <div className="table-responsive">
              <table className="campus-table">
                <thead>
                  <tr>
                    <th>Kode Ruangan</th>
                    <th>Gedung</th>
                    <th>Kategori Ruangan</th>
                    <th>Kapasitas</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody id="s2RoomTableBody"></tbody>
              </table>
            </div>
          </div>

          <div className="card wizard-edit-card">
            <div className="card-header">
              <h3 className="card-title">Input Data Ruangan &amp; Laboratorium</h3>
              <ImportButton kind="rooms" label="Impor Ruangan & Lab" />
            </div>
            <div className="card-body">
              <form id="step2RoomForm" className="crud-form-grid crud-form-grid-3">
                <input type="hidden" id="s2EditingKode" defaultValue="" />
                <div className="form-group">
                  <label htmlFor="s2KodeRuangan">Kode Ruangan</label>
                  <input type="text" id="s2KodeRuangan" className="input-control" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s2Gedung">Gedung</label>
                  <input type="text" id="s2Gedung" className="input-control" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s2Kategori">Kategori Ruangan</label>
                  <select id="s2Kategori" className="select-control" required defaultValue="">
                    <option value="" hidden></option>
                    <option value="Kelas Teori">Kelas Teori</option>
                    <option value="Kelas Praktikum">Kelas Praktikum</option>
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="s2Kapasitas">Kapasitas Mahasiswa</label>
                  <input type="number" id="s2Kapasitas" className="input-control" min="5" max="200" defaultValue="40" required />
                </div>
                <div className="crud-form-actions">
                  <button type="submit" className="btn btn-primary btn-sm" id="s2SubmitBtn">Tambah Ruangan</button>
                  <button type="button" className="btn btn-outline btn-sm" id="s2CancelEditBtn" style={{ display: 'none' }}>Batal Edit</button>
                </div>
              </form>
            </div>
          </div>

        </div>

        {/* PENUGASAN SEMESTER */}
        <div className="wizard-panel" id="wizardStepPanel3">
          <div className="card">
            <div className="card-header">
              <div className="wizard-card-label">
                <h3 className="card-title">Penugasan</h3>
                <span id="s3BadgeCount" className="wizard-card-count">0 Penugasan</span>
              </div>
              <div className="wizard-table-filters">
                <select id="s3SemesterFilter" className="select-control" aria-label="Filter semester penugasan"></select>
                <input type="search" id="s3SearchInput" className="input-control" aria-label="Cari penugasan"
                  placeholder="Cari MK, kelas, atau dosen..." />
              </div>
            </div>
            <div className="table-responsive">
              <table className="campus-table" role="table" aria-label="Penugasan">
                <thead role="rowgroup">
                  <tr role="row">
                    <th>No</th>
                    <th>Kode MK</th>
                    <th>Nama Mata Kuliah</th>
                    <th>Semester</th>
                    <th>Kelas</th>
                    <th>Dosen Pengampu</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody id="s3AssignmentTableBody" role="rowgroup"></tbody>
              </table>
            </div>
          </div>

          <div className="card wizard-edit-card">
            <div className="card-header">
              <h3 className="card-title">Input Penugasan Mengajar Semester</h3>
              <ImportButton kind="assignments_input" label="Impor Penugasan" />
            </div>
            <div className="card-body">
              <form id="step3AssignmentForm" className="crud-form-grid crud-form-grid-4">
                <input type="hidden" id="s3EditingId" defaultValue="" />
                <div className="form-group">
                  <label htmlFor="s3KodeMk">Nama Mata Kuliah</label>
                  <select id="s3KodeMk" className="select-control" required></select>
                </div>
                <div className="form-group">
                  <label htmlFor="s3Semester">Semester</label>
                  <select id="s3Semester" className="select-control" required></select>
                </div>
                <div className="form-group">
                  <label htmlFor="s3Kelas">Kelas</label>
                  <select id="s3Kelas" className="select-control" required></select>
                </div>
                <div className="form-group">
                  <label htmlFor="s3Dosen">Dosen Pengampu</label>
                  <select id="s3Dosen" className="select-control" required></select>
                </div>
                <div className="crud-form-actions">
                  <button type="submit" className="btn btn-primary btn-sm" id="s3SubmitBtn">Tambah Penugasan</button>
                  <button type="button" className="btn btn-outline btn-sm" id="btnOpenAddDosenModal">Tambah Dosen</button>
                  <button type="button" className="btn btn-outline btn-sm" id="s3CancelEditBtn" style={{ display: 'none' }}>Batal Edit</button>
                </div>
              </form>
            </div>
          </div>

        </div>

        {/* BLOKIR RUANG BERSAMA */}
        <div className="wizard-panel" id="wizardStepPanel4">
          <div className="card">
            <div className="card-header">
              <div className="wizard-card-label">
                <h3 className="card-title">Daftar Blokir Ruangan Aktif</h3>
                <span id="s4BadgeCount" className="wizard-card-count">0 Aturan</span>
              </div>
            </div>
            <div className="table-responsive">
              <table className="campus-table">
                <thead>
                  <tr>
                    <th>Kode Ruangan</th>
                    <th>Hari</th>
                    <th>Jam Mulai</th>
                    <th>Jam Selesai</th>
                    <th>Keterangan</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody id="s4RoomBlockTableBody"></tbody>
              </table>
            </div>
          </div>

          <div className="card wizard-edit-card">
            <div className="card-header">
              <h3 className="card-title">Blokir Ruang Bersama Prodi Lain</h3>
              <ImportButton kind="room_blocks" label="Impor Blokir Ruangan" />
            </div>
            <div className="card-body">
              <form id="step4RoomBlockForm" className="crud-form-grid">
                <input type="hidden" id="s4EditingId" defaultValue="" />
                  <div className="form-group">
                    <label htmlFor="s4KodeRuangan">Kode Ruangan</label>
                    <select id="s4KodeRuangan" className="select-control" required></select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="s4Hari">Hari</label>
                    <select id="s4Hari" className="select-control" required defaultValue="">
                      <option value="" hidden></option>
                      <option value="Senin">Senin</option>
                      <option value="Selasa">Selasa</option>
                      <option value="Rabu">Rabu</option>
                      <option value="Kamis">Kamis</option>
                      <option value="Jumat">Jumat</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="s4Mulai">Jam Mulai</label>
                    <input type="time" id="s4Mulai" className="input-control" required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="s4Selesai">Jam Selesai</label>
                    <input type="time" id="s4Selesai" className="input-control" required />
                  </div>
                <div className="form-group wizard-wide-field">
                  <label htmlFor="s4Ket">Keterangan</label>
                  <input type="text" id="s4Ket" className="input-control" />
                </div>
                <div className="crud-form-actions">
                  <button type="submit" className="btn btn-primary btn-sm" id="s4SubmitBtn">Tambah Blokir Ruangan</button>
                  <button type="button" className="btn btn-outline btn-sm" id="s4CancelEditBtn" style={{ display: 'none' }}>Batal Edit</button>
                </div>
              </form>
            </div>
          </div>

        </div>

        {/* DOSEN BERHALANGAN */}
        <div className="wizard-panel" id="wizardStepPanel5">
          <div className="card">
            <div className="card-header">
              <div className="wizard-card-label">
                <h3 className="card-title">Daftar Dosen Berhalangan Aktif</h3>
                <span id="s5BadgeCount" className="wizard-card-count">0 Aturan</span>
              </div>
            </div>
            <div className="table-responsive">
              <table className="campus-table">
                <thead>
                  <tr>
                    <th>Nama Lengkap Dosen</th>
                    <th>Hari Berhalangan</th>
                    <th>Jam Mulai</th>
                    <th>Jam Selesai</th>
                    <th>Keterangan</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody id="s5DosenBlockTableBody"></tbody>
              </table>
            </div>
          </div>

          <div className="card wizard-edit-card">
            <div className="card-header">
              <h3 className="card-title">Aturan Dosen Berhalangan Mengajar</h3>
              <ImportButton kind="lecturer_unavailability" label="Impor Aturan Dosen" />
            </div>
            <div className="card-body">
              <form id="step5DosenBlockForm" className="crud-form-grid">
                <input type="hidden" id="s5EditingId" defaultValue="" />
                <div className="form-group wizard-wide-field">
                  <label htmlFor="s5NamaDosen">Nama Lengkap Dosen</label>
                  <select id="s5NamaDosen" className="select-control" required></select>
                </div>
                  <div className="form-group">
                    <label htmlFor="s5Hari">Hari Berhalangan</label>
                    <select id="s5Hari" className="select-control" required defaultValue="">
                      <option value="" hidden></option>
                      <option value="Senin">Senin</option>
                      <option value="Selasa">Selasa</option>
                      <option value="Rabu">Rabu</option>
                      <option value="Kamis">Kamis</option>
                      <option value="Jumat">Jumat</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="s5Ket">Keterangan</label>
                    <input type="text" id="s5Ket" className="input-control" />
                  </div>
                  <div className="form-group">
                    <label htmlFor="s5Mulai">Jam Mulai</label>
                    <input type="time" id="s5Mulai" className="input-control" required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="s5Selesai">Jam Selesai</label>
                    <input type="time" id="s5Selesai" className="input-control" required />
                  </div>
                <div className="crud-form-actions">
                  <button type="submit" className="btn btn-primary btn-sm" id="s5SubmitBtn">Tambah Dosen Berhalangan</button>
                  <button type="button" className="btn btn-outline btn-sm" id="s5CancelEditBtn" style={{ display: 'none' }}>Batal Edit</button>
                </div>
              </form>
            </div>
          </div>

        </div>

        {/* STEP 6: GENERATE & SIMPAN HISTORY */}
        <div className="wizard-panel" id="wizardStepPanel6">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Ringkasan Input Optimasi</h3>
            </div>
            <div className="card-body">
              <div className="crud-form-grid crud-form-grid-3" style={{ marginBottom: '18px' }}>
                <div className="form-group">
                  <label htmlFor="genSemesterDisplay">Periode Semester Terpilih</label>
                  <input type="text" id="genSemesterDisplay" className="input-control" readOnly />
                </div>
                <div className="form-group">
                  <label htmlFor="genTahunDisplay">Tahun Ajaran</label>
                  <input type="text" id="genTahunDisplay" className="input-control" readOnly />
                </div>
                <div className="form-group">
                  <label htmlFor="genHistoryLabel">Nama Hasil Jadwal (Opsional)</label>
                  <input type="text" id="genHistoryLabel" className="input-control" />
                </div>
              </div>

              <div id="genSummaryGrid" className="gen-summary-grid"></div>

            </div>
          </div>
          <div className="card wizard-edit-card">
            <div className="card-header"><h3 className="card-title">Jalankan Optimasi</h3></div>
            <div className="card-body">
              <p id="optimizeReadiness" className="audit-description"></p>
              <div className="optimize-banner">
                <div className="optimize-top">
                  <div className="form-group">
                    <label htmlFor="solverTimeoutSelect">Batas Waktu Solver</label>
                    <select id="solverTimeoutSelect" className="select-control" defaultValue="60">
                      <option value="30">30 detik</option>
                      <option value="60">60 detik</option>
                      <option value="120">120 detik</option>
                    </select>
                  </div>
                  <button className="btn btn-primary" id="btnRunOptimize" type="button">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polygon points="5 3 19 12 5 21 5 3" />
                    </svg>
                    Jalankan Optimasi
                  </button>
                </div>

                <div id="optimizeProgressBox" style={{ marginTop: '16px', display: 'none' }}>
                  <div role="status"
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: '700', marginBottom: '6px' }}>
                    <span id="optimizeProgressMsg">Menyiapkan solver...</span>
                    <span id="optimizeElapsed">0 detik</span>
                  </div>
                  <progress id="optimizeProgressBar" aria-label="Status optimasi"></progress>
                </div>

                <div id="genSuccessBox" className="gen-success-box" style={{ display: 'none' }}>
                  <div>
                    <strong>Jadwal berhasil disimpan ke workspace ini.</strong>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" id="btnViewGeneratedResult">
                    Lihat Hasil Jadwal
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </section>
  )
}
