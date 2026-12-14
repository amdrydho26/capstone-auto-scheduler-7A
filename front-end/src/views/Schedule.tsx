import type { ReactNode } from 'react'

export function Schedule({ active, exportMenu }: { active: boolean; exportMenu: ReactNode }) {
  return (
    <section id="view-jadwal" className={active ? "view-section active" : "view-section"} aria-labelledby="activeScheduleTitle">
      <div className="section-header-bar">
        <div>
          <h2 id="activeScheduleTitle" tabIndex={-1}>Hasil Jadwal</h2>
          <p id="activeScheduleSubtitle">Jadwal perkuliahan di workspace ini.</p>
        </div>
        <div className="header-control-group">
          <div className="segmented-control" role="group" aria-label="Pilih tampilan jadwal">
            <button className="seg-btn" id="viewModeTableBtn" type="button" aria-label="Tampilan Daftar">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <line x1="3" y1="6" x2="3.01" y2="6" />
                <line x1="3" y1="12" x2="3.01" y2="12" />
                <line x1="3" y1="18" x2="3.01" y2="18" />
              </svg>
              <span>Daftar</span>
            </button>
            <button className="seg-btn active" id="viewModeCalendarBtn" type="button" aria-label="Tampilan Kotak">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
              <span>Kotak</span>
            </button>
          </div>
          {exportMenu}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="filter-panel">
        <div className="filter-grid">
          <div className="filter-field filter-search-field">
            <label htmlFor="filterQuery">Cari MK / Kode / Dosen</label>
            <div className="input-with-clear schedule-search">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></svg>
              <input id="filterQuery" type="text" className="input-control" placeholder="Ketik kata kunci" />
              <button type="button" className="clear-input-btn" id="clearFilterQuery" aria-label="Bersihkan filter">&times;</button>
            </div>
          </div>
          <div className="filter-field">
            <label htmlFor="filterSemester">Semester</label>
            <select id="filterSemester" className="select-control">
              <option value="">Semua Semester</option>
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="filterKelas">Kelas Mahasiswa</label>
            <select id="filterKelas" className="select-control">
              <option value="">Semua Kelas</option>
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="filterDosen">Dosen Pengampu</label>
            <select id="filterDosen" className="select-control">
              <option value="">Semua Dosen</option>
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="filterRuangan">Ruangan / Lab</label>
            <select id="filterRuangan" className="select-control">
              <option value="">Semua Ruangan</option>
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="filterTipe">Tipe Sesi</label>
            <select id="filterTipe" className="select-control">
              <option value="">Semua Tipe</option>
              <option value="Teori">Teori</option>
              <option value="Praktikum">Praktikum</option>
            </select>
          </div>
          <button className="btn reset-filters" id="btnResetFilters" type="button" aria-label="Reset filter" title="Reset filter">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 5v5h5m-5 0a9 9 0 1 1 1 8" /></svg>
          </button>
        </div>
      </div>

      {/* Calendar / Kotak View */}
      <div id="scheduleCalendarContainer" className="weekly-grid-wrapper"></div>

      {/* List / Table View with Pagination */}
      <div id="scheduleTableContainer" className="card" style={{ display: 'none' }}>
        <div className="table-responsive">
          <table className="campus-table">
            <thead>
              <tr>
                <th>No</th>
                <th>Hari &amp; Jam</th>
                <th>Ruangan</th>
                <th>Mata Kuliah</th>
                <th>SKS / Tipe</th>
                <th>Kelas</th>
                <th>Dosen Pengampu</th>
              </tr>
            </thead>
            <tbody id="scheduleTableBody"></tbody>
          </table>
        </div>
        <div className="pagination-bar" id="schedulePaginationBar"></div>
      </div>
    </section>
  )
}
