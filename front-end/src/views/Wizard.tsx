import type { ReactNode } from 'react'
import { RadioCards } from './RadioCards'

function ImportButton({ kind, label }: { kind: string; label: string }) {
  return (
    <button type="button" className="btn btn-outline wizard-icon-button" data-import-kind={kind} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4h6l3 3v13H10v-4m0-8V4h2m5 0v4h4M3 12h11m-3-3 3 3-3 3" />
      </svg>
    </button>
  )
}

function StepButton({ next = false }: { next?: boolean }) {
  const label = next ? 'Lanjut' : 'Kembali'
  return (
    <button type="button" className={`btn ${next ? 'btn-primary' : 'btn-outline'} wizard-step-action`} id={next ? 'wizardNext' : 'wizardBack'} aria-label={label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={next ? 'M4 12h15m-6-6 6 6-6 6' : 'M20 12H5m6-6-6 6 6 6'} />
      </svg>
      <span className="wizard-step-action-label" aria-hidden="true"><span>{label}</span></span>
    </button>
  )
}

function WizardCardHeader({ title, count, children }: { title: string; count?: { id: string; text: string }; children?: ReactNode }) {
  return (
    <div className="card-header">
      <div className="wizard-card-label" data-list-title={count?.id}>
        <h3 className="card-title">{title}</h3>
        {count && <span id={count.id} className="wizard-card-count">{count.text}</span>}
        {count && <button type="button" className="btn btn-outline wizard-icon-button wizard-select-toggle" data-select-action="start" aria-label={`Pilih beberapa data ${title}`} title="Pilih beberapa data">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="13" height="13" rx="2" /><path d="m6 9 2 2 5-5m6 2h2v13H8v-2" /></svg>
        </button>}
      </div>
      {count && <div className="wizard-selection" role="group" aria-label={`Pilihan ${title}`} hidden>
        <button type="button" className="btn btn-outline btn-sm" data-select-action="cancel">Batal Pilih</button>
        <button type="button" className="btn btn-outline btn-sm" data-select-action="all">Pilih Semua</button>
        <button type="button" className="btn btn-outline btn-sm danger" data-select-action="delete" disabled>Hapus Terpilih</button>
      </div>}
      {children}
    </div>
  )
}

function WizardInputCard({ step, title, formId, importKind, importLabel, action, children }: {
  step: number; title: string; formId: string; importKind: string; importLabel: string; action: string; children: ReactNode;
}) {
  const statusId = `s${step}FormStatus`
  return (
    <div className="card wizard-edit-card wizard-input-card" data-form-state="idle">
      <WizardCardHeader title={title}>
        <ImportButton kind={importKind} label={importLabel} />
      </WizardCardHeader>
      <div className="card-body">
        <form id={formId} className="crud-form-grid" aria-describedby={statusId}>
          {children}
        </form>
      </div>
      <div className="wizard-input-footer">
        <p id={statusId} className="wizard-form-status" role="status">Lengkapi kolom wajib.</p>
        <div className="wizard-form-actions">
          <button type="submit" form={formId} className="btn btn-primary wizard-submit" id={`s${step}SubmitBtn`} disabled>{action}</button>
          <button type="button" className="btn btn-outline wizard-icon-button wizard-clear" id={`s${step}ClearBtn`} title="Kosongkan input" aria-label="Kosongkan input">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 4 8 7-7 9H8l-5-5 9-11ZM7 10l9 8m-3 2h8" /></svg>
          </button>
          {step === 3 && <button type="button" className="btn btn-outline" id="btnOpenAddDosenModal">Tambah Dosen</button>}
          <button type="button" className="btn btn-outline" id={`s${step}CancelEditBtn`} hidden>Batal Edit</button>
        </div>
      </div>
    </div>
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
          <StepButton />
          <StepButton next />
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
            <WizardCardHeader title="Mata Kuliah" count={{ id: 's1BadgeCount', text: '0 Mata Kuliah' }}>
              <input type="search" id="s1CourseSearch" className="input-control wizard-table-search" aria-label="Cari mata kuliah" placeholder="Cari mata kuliah…" />
            </WizardCardHeader>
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

          <WizardInputCard step={1} title="Input Mata Kuliah" formId="step1CourseForm" importKind="courses" importLabel="Impor Mata Kuliah" action="Tambah Mata Kuliah">
              <input type="hidden" id="s1EditingKode" defaultValue="" />
              <fieldset className="wizard-fields">
                <legend>Identitas Mata Kuliah</legend>
                <div className="form-group">
                  <label htmlFor="s1KodeMk">Kode MK</label>
                  <input type="text" id="s1KodeMk" className="input-control" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s1NamaMk">Nama Mata Kuliah</label>
                  <input type="text" id="s1NamaMk" className="input-control" required />
                </div>
                <RadioCards name="s1TipeMk" label="Tipe MK" options={[["Wajib", "Wajib"], ["Pilihan", "Pilihan"]]} required />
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
              </fieldset>
              <fieldset className="wizard-fields wizard-credit-fields">
                <legend>Beban SKS</legend>
                <div className="form-group">
                  <label htmlFor="s1SksTeori">Teori</label>
                  <input type="number" id="s1SksTeori" className="input-control" min="0" max="6" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s1SksPrak">Praktikum</label>
                  <input type="number" id="s1SksPrak" className="input-control" min="0" max="6" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s1TotalSks">Total</label>
                  <input type="number" id="s1TotalSks" className="input-control" readOnly />
                </div>
              </fieldset>
              <fieldset className="wizard-fields">
                <legend>Detail Kurikulum <span>· Opsional</span></legend>
                <div className="form-group">
                  <label htmlFor="s1NamaInggris">Nama Inggris</label>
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
              </fieldset>
          </WizardInputCard>

        </div>

        {/* MASTER RUANGAN & LAB */}
        <div className="wizard-panel" id="wizardStepPanel2">
          <div className="card">
            <WizardCardHeader title="Ruangan & Lab" count={{ id: 's2BadgeCount', text: '0 Ruangan' }}>
              <input type="search" id="s2RoomSearch" className="input-control wizard-table-search" aria-label="Cari ruangan" placeholder="Cari ruangan…" />
            </WizardCardHeader>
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

          <WizardInputCard step={2} title="Input Ruangan & Lab" formId="step2RoomForm" importKind="rooms" importLabel="Impor Ruangan & Lab" action="Tambah Ruangan">
                <input type="hidden" id="s2EditingKode" defaultValue="" />
                <div className="form-group">
                  <label htmlFor="s2KodeRuangan">Kode Ruangan</label>
                  <input type="text" id="s2KodeRuangan" className="input-control" required />
                </div>
                <div className="form-group">
                  <label htmlFor="s2Gedung">Gedung</label>
                  <input type="text" id="s2Gedung" className="input-control" required />
                </div>
                 <div className="wizard-wide-field"><RadioCards name="s2Kategori" label="Kategori Ruangan" options={[["Kelas Teori", "Kelas Teori"], ["Kelas Praktikum", "Kelas Praktikum"]]} required /></div>
                <div className="form-group">
                  <label htmlFor="s2Kapasitas">Kapasitas Mahasiswa</label>
                  <input type="number" id="s2Kapasitas" className="input-control" min="5" max="200" defaultValue="40" required />
                </div>
          </WizardInputCard>

        </div>

        {/* PENUGASAN SEMESTER */}
        <div className="wizard-panel" id="wizardStepPanel3">
          <div className="card">
            <WizardCardHeader title="Penugasan" count={{ id: 's3BadgeCount', text: '0 Penugasan' }}>
              <div className="wizard-table-filters">
                <select id="s3SemesterFilter" className="select-control" aria-label="Filter semester penugasan"></select>
                <input type="search" id="s3SearchInput" className="input-control" aria-label="Cari penugasan"
                  placeholder="Cari penugasan…" />
              </div>
            </WizardCardHeader>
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

          <WizardInputCard step={3} title="Input Penugasan" formId="step3AssignmentForm" importKind="assignments_input" importLabel="Impor Penugasan" action="Tambah Penugasan">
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
          </WizardInputCard>

        </div>

        {/* BLOKIR RUANG BERSAMA */}
        <div className="wizard-panel" id="wizardStepPanel4">
          <div className="card">
            <WizardCardHeader title="Blokir Ruangan" count={{ id: 's4BadgeCount', text: '0 Aturan' }} />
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

          <WizardInputCard step={4} title="Input Blokir Ruangan" formId="step4RoomBlockForm" importKind="room_blocks" importLabel="Impor Blokir Ruangan" action="Tambah Blokir Ruangan">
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
          </WizardInputCard>

        </div>

        {/* DOSEN BERHALANGAN */}
        <div className="wizard-panel" id="wizardStepPanel5">
          <div className="card">
            <WizardCardHeader title="Dosen Berhalangan" count={{ id: 's5BadgeCount', text: '0 Aturan' }} />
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

          <WizardInputCard step={5} title="Input Dosen Berhalangan" formId="step5DosenBlockForm" importKind="lecturer_unavailability" importLabel="Impor Aturan Dosen" action="Tambah Dosen Berhalangan">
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
          </WizardInputCard>

        </div>

        {/* STEP 6: GENERATE & SIMPAN HISTORY */}
        <div className="wizard-panel" id="wizardStepPanel6">
           <div className="card solver-summary-card">
            <WizardCardHeader title="Ringkasan Input Optimasi" />
            <div className="card-body">
              <div id="genSummaryGrid" className="gen-summary-grid"></div>
               <section className="solver-terminal" aria-labelledby="solverTerminalTitle">
                 <h4 id="solverTerminalTitle">Terminal · Google OR-Tools CP-SAT</h4>
                 <pre id="solverLog" tabIndex={0} aria-labelledby="solverTerminalTitle">Belum ada log. Jalankan optimasi untuk memulai.</pre>
               </section>
            </div>
          </div>
           <div className="card wizard-edit-card solver-run-card">
            <WizardCardHeader title="Jalankan Optimasi" />
            <div className="card-body">
               <div className="solver-clock">
                 <label id="solverTimerLabel" htmlFor="solverTimeoutSelect">Batas waktu CP-SAT (detik)</label>
                 <input type="number" id="solverTimeoutSelect" className="input-control" min="1" max="300" step="1" defaultValue="60" required />
                 <output id="solverTimer" role="timer" hidden />
                 <p id="optimizeProgressMsg" role="status" />
                 <button id="solverChangeLimit" type="button" className="btn btn-outline btn-sm" hidden>Ubah Batas Waktu</button>
               </div>
              <p id="optimizeReadiness" className="audit-description"></p>
               <div className="form-group">
                 <label htmlFor="genHistoryLabel">Nama Hasil Jadwal (Opsional)</label>
                 <input type="text" id="genHistoryLabel" className="input-control" />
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
             <div className="wizard-input-footer wizard-form-actions">
               <button className="btn btn-primary wizard-submit" id="btnRunOptimize" type="button">Jalankan Optimasi</button>
            </div>
          </div>

        </div>
      </div>
    </section>
  )
}
