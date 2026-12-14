/* ============================================================================
   SIPMA - Sistem Informasi Penjadwalan Mata Kuliah Akademik
   Workspace selection, schedule builder, timetable, and results summary
   ============================================================================ */

import { dashboardMetrics, METRICS_SHEET, parseMetrics, workbookSections } from './modelMetrics.js';

const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat"];
const formatDuration = (seconds) => Number.isFinite(seconds) ? `${seconds.toLocaleString('id-ID', { maximumFractionDigits: 2 })} detik` : 'Tidak tercatat';

const HC_LABELS = {
  "HC-00_unassigned": "Kelengkapan Penugasan Sesi",
  "HC-01_lecturer_conflict": "Dosen Tidak Bentrok Mengajar",
  "HC-02_room_conflict": "Ruangan & Lab Tidak Bentrok",
  "HC-03_class_conflict": "Kelas Mahasiswa Tidak Bentrok",
  "HC-04_capacity_deficit": "Kapasitas Ruangan Memadai",
  "HC-05_room_category_mismatch": "Praktikum di Lab, Teori di Ruang Teori",
  "HC-06_duration_mismatch": "Bobot SKS Sesuai Slot Waktu",
  "HC-07_rest_hour_violation": "Jam Istirahat (12:11 - 12:59)",
  "HC-08_room_blockade_violation": "Blokir Ruang Bersama",
  "HC-09_lecturer_unavailability": "Dosen Berhalangan",
};

const TAB_LABELS = {
  dashboard: "Dashboard",
  "buat-jadwal": "Buat Jadwal",
  jadwal: "Hasil Jadwal",
  ringkasan: "Ringkasan Hasil",
};

const STORAGE_KEYS = {
  viewMode: "sri_schedule_view_mode",
  filters: "sri_schedule_filters",
  workspaces: "sri_workspaces_v1",
};

const API_BASE = '/api/v1';

// The scheduling controller owns the dynamic contents of the view slots. React
// owns the workspace chooser, navigation, and shell around those slots.
export function mountPortal(root, onView) {
  const lifecycle = new AbortController();
  const timers = new Set();
  const get = (id) => root.querySelector(`#${CSS.escape(id)}`);
  const listen = (element, type, handler) => element.addEventListener(type, handler, { signal: lifecycle.signal });

  const state = {
    overview: null,
    assignments: [],
    batches: [],
    activeBatchId: null,
    workspaces: [],
    activeWorkspaceId: null,
    loadRevision: 0,
    loadStatus: "loading",
    pendingWrites: 0,
    backendMaster: null,
    workingSemesterType: "Ganjil", // "Ganjil" | "Genap"
    viewMode: "calendar", // "calendar" | "table"
    activeTab: "dashboard",
    pagination: {
      schedule: { page: 1, pageSize: 25 },
    },
    wizard: {
      currentStep: 1,
      maxUnlockedStep: 1,
      completedSteps: new Set(),
      selections: new Map(),
    },
    crudModalContext: null,
    filtersRestored: false,
  };

  function cloneData(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadWorkspacesFromStorage() {
    try {
      const raw = readStorage(STORAGE_KEYS.workspaces);
      const parsed = raw ? JSON.parse(raw) : [];
      state.workspaces = Array.isArray(parsed) ? parsed : [];
    } catch {
      state.workspaces = [];
    }
  }

  function saveWorkspacesToStorage() {
    writeStorage(STORAGE_KEYS.workspaces, JSON.stringify(state.workspaces));
  }

  function removeStoredWorkspaces(ids) {
    const removed = state.workspaces.filter((workspace) => ids.includes(workspace.id));
    if (!removed.length) return;
    state.workspaces = state.workspaces.filter((workspace) => !ids.includes(workspace.id));
    saveWorkspacesToStorage();
    for (const workspace of removed) {
      try { localStorage.removeItem(`${STORAGE_KEYS.filters}_${workspace.id}`); } catch {}
    }
  }

  function getActiveWorkspace() {
    return state.workspaces.find((w) => w.id === state.activeWorkspaceId) || null;
  }

  function buildBackendMasterForType(semType, backendData) {
    const isGenap = semType === "Genap";
    const courses = (backendData.courses || [])
      .filter((c) => (isGenap ? c.semester % 2 === 0 : c.semester % 2 === 1))
      .map((c) => ({
        ...c,
        nama_inggris: c.nama_inggris || "",
        kategori_kurikulum: c.tipe === "pilihan" ? "MK Pilihan" : "MK Wajib",
        rumpun_peminatan: c.tipe_ruangan || "-",
        prasyarat: "-",
      }));
    const classes = (backendData.classes || []).filter((cl) => (isGenap ? cl.semester % 2 === 0 : cl.semester % 2 === 1));
    const courseIds = new Set(courses.map((course) => course.id));
    return {
      courses: cloneData(courses),
      rooms: cloneData(backendData.rooms || []),
      lecturers: cloneData(backendData.lecturers || []),
      classes: cloneData(classes),
      assignments_input: backendData.assignments_input.filter((row) => courseIds.has(row.course_id)),
      room_blocks: cloneData(backendData.room_blocks || []),
      lecturer_unavailability: cloneData(backendData.lecturer_unavailability || []),
      room_blocks_complete: backendData.room_blocks_complete,
      lecturer_preferences_complete: backendData.lecturer_preferences_complete,
    };
  }

  function publishView(focus) {
    if (lifecycle.signal.aborted) return;
    const active = getActiveWorkspace();
    const ready = state.loadStatus === 'ready';
    onView({
      workspace: active ? { id: active.id, name: active.name, type: active.type, tahun_akademik: active.tahun_akademik, createdAt: active.createdAt } : null,
      workspaces: state.workspaces.map((w) => {
        const batch = findWorkspaceBatch(w);
        return {
          id: w.id, name: w.name, type: w.type, tahun_akademik: w.tahun_akademik,
          courses: (w.snapshot?.courses || []).length,
          schedule: Array.isArray(batch?.items) ? `${batch.items.length} sesi` : w.activeBatchId ? 'Hasil tersimpan' : 'Belum ada',
          importedFrom: w.importedFrom || null,
        };
      }),
      landingStatus: state.loadStatus,
      active: state.activeTab,
      canExport: Boolean(active && ready && state.activeBatchId && state.assignments.length),
      updatedAt: ready ? state.overview?.batch?.created_at ?? null : null,
    }, focus);
  }

  function showWorkspaceLanding() {
    if (state.pendingWrites) {
      showToast("Tunggu hingga perubahan selesai disimpan sebelum keluar dari workspace.", "warning");
      return;
    }
    state.loadRevision += 1;
    state.activeWorkspaceId = null;
    get('sidebarAlerts').replaceChildren();
    state.activeBatchId = null;
    state.overview = null;
    state.assignments = [];
    state.filtersRestored = false;
    state.loadStatus = state.backendMaster ? 'ready' : state.loadStatus;
    renderOfficialPrintView([]);
    closeSessionModal();
    closeCrudModal();
    publishView('#workspaceLandingTitle');
  }

  async function enterWorkspace(wsId) {
    const ws = state.workspaces.find((w) => w.id === wsId);
    if (!ws || state.activeWorkspaceId || state.pendingWrites || state.loadStatus !== 'ready') return;
    state.activeWorkspaceId = ws.id;
    get('toastContainer').replaceChildren();
    state.workingSemesterType = ws.type;
    state.filtersRestored = false;
    resetScheduleFilters();
    resetWizard();
    const loading = loadPortalData();
    switchTab("dashboard", { focus: true });
    await loading;
  }

  function mutateActiveWorkspaceSnapshot(updater) {
    const ws = getActiveWorkspace();
    if (!ws || !ws.snapshot) return;
    updater(ws.snapshot);
    saveWorkspacesToStorage();
  }

  function openNewWorkspaceModal() {
    if (state.activeWorkspaceId || state.pendingWrites || state.loadStatus !== 'ready') return;

    openCrudModal(
      "Buat Workspace",
      `
        <div class="workspace-create-fields">
        <div class="form-group">
          <label for="mWsName">Nama Workspace</label>
          <input type="text" id="mWsName" class="input-control" placeholder="Contoh: Jadwal Ganjil 2026/2027" required />
        </div>
          <fieldset id="mWsType" class="radio-field"><legend>Jenis Workspace</legend><div class="radio-cards">
            <label><input type="radio" name="mWsType" value="Ganjil" checked /><span>Ganjil</span></label>
            <label><input type="radio" name="mWsType" value="Genap" /><span>Genap</span></label>
          </div></fieldset>
          <div class="form-group">
            <label for="mWsYear">Tahun Akademik</label>
            <input type="text" id="mWsYear" class="input-control" value="2026/2027" required />
          </div>
        </div>
      `,
      async () => {
        const name = get("mWsName").value.trim();
        const type = radioValue('mWsType');
        const tahun = get("mWsYear").value.trim() || "2026/2027";
        if (!name) throw new Error("Nama workspace wajib diisi.");

        const newWs = {
          id: `ws-${crypto.randomUUID()}`,
          createdAt: new Date().toISOString(),
          name,
          type,
          tahun_akademik: tahun,
          activeBatchId: null,
          snapshot: { courses: [], rooms: [], assignments_input: [], room_blocks: [], lecturer_unavailability: [], room_blocks_complete: true, lecturer_preferences_complete: true },
        };
        state.workspaces.push(newWs);
        saveWorkspacesToStorage();
        closeCrudModal();
        await enterWorkspace(newWs.id);
        showToast(`Workspace "${name}" (${type}) berhasil dibuat.`, "success");
      }
    );

  }

  function deleteWorkspaceById(wsId) {
    if (state.activeWorkspaceId || state.pendingWrites || state.loadStatus !== 'ready') return;
    const target = state.workspaces.find((w) => w.id === wsId);
    if (!target) return;
    confirmDelete('Hapus Workspace?', `Semua data input dan hasil jadwal di workspace “${target.name}” ikut terhapus. Tindakan ini tidak dapat dibatalkan.`, async () => {
      state.pendingWrites += 1;
      try {
        await apiFetch(`/workspaces/${encodeURIComponent(wsId)}`, { method: 'DELETE' });
        removeStoredWorkspaces([wsId]);
        state.batches = state.batches.filter((batch) => batch.workspace_id !== wsId);
        publishView('#workspaceLandingTitle');
        showToast(`Workspace "${target.name}" dihapus.`, "success");
      } finally {
        state.pendingWrites -= 1;
      }
    }, target.name);
  }

  function confirmDelete(title, warning, action, name = null) {
    const dialog = get('deleteDialog');
    const input = get('deleteName');
    const submit = get('deleteSubmit');
    const error = get('deleteError');
    get('deleteTitle').textContent = title;
    get('deleteWarning').textContent = warning;
    get('deleteNameWrap').hidden = name === null;
    input.value = '';
    error.textContent = '';
    let busy = false;
    const valid = () => name === null || input.value === name;
    const sync = () => { submit.disabled = busy || !valid(); };
    const cancel = get('deleteCancel');
    cancel.onclick = () => dialog.close();
    dialog.oncancel = (event) => { if (busy) event.preventDefault(); };
    input.oninput = sync;
    get('deleteForm').onsubmit = async (event) => {
      event.preventDefault();
      if (busy || !valid()) return;
      busy = cancel.disabled = true;
      input.readOnly = true;
      error.textContent = '';
      sync();
      try {
        await action();
        if (dialog.open) dialog.close();
      } catch (err) {
        error.textContent = err.message;
      } finally {
        busy = cancel.disabled = input.readOnly = false;
        sync();
      }
    };
    sync();
    dialog.showModal();
    cancel.focus();
  }

  function workspaceCatalogUrl(path, workspaceId = state.activeWorkspaceId) {
    return workspaceId ? `${path}?workspace_id=${encodeURIComponent(workspaceId)}` : path;
  }

  function findWorkspaceBatch(workspace) {
    return state.batches.find((batch) => String(batch.id) === String(workspace.activeBatchId) &&
      (!batch.workspace_id || batch.workspace_id === workspace.id) &&
      batch.semester_akademik === workspace.type && batch.tahun_ajaran === workspace.tahun_akademik);
  }

  function readStorage(key, fallback = null) {
    try {
      const val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch {}
  }

  // ---------------- Utility Helpers ----------------
  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message, type = "info", duration = 4300) {
    const container = get(state.activeWorkspaceId ? "sidebarAlerts" : "toastContainer");
    if (!container || lifecycle.signal.aborted) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    while (container.children.length > 3) container.firstElementChild.remove();
    const timer = setTimeout(() => {
      el.remove();
      timers.delete(timer);
    }, duration);
    timers.add(timer);
  }

  async function apiFetch(url, options = {}) {
    const writesWorkspace = options.method && options.method !== "GET" && Boolean(getActiveWorkspace());
    const fullUrl = /^https?:\/\//i.test(url) ? url : `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`;
    if (writesWorkspace) state.pendingWrites += 1;
    try {
      const resp = await fetch(fullUrl, { ...options, signal: lifecycle.signal });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        let msg = `Permintaan gagal (${resp.status})`;
        if (typeof data.detail === "string") msg = data.detail;
        else if (Array.isArray(data.detail)) msg = data.detail.map((d) => d.msg || JSON.stringify(d)).join("; ");
        throw new Error(msg);
      }
      return data;
    } finally {
      if (writesWorkspace) state.pendingWrites -= 1;
    }
  }

  function switchTab(tabName, { focus = false } = {}) {
    if (!getActiveWorkspace()) return;
    const target = Object.hasOwn(TAB_LABELS, tabName) ? tabName : "dashboard";
    state.activeTab = target;
    if (target === 'dashboard' || target === 'ringkasan') loadModelMetrics();

    publishView(focus ? `#view-${target} h2` : undefined);
  }

  function exportSchedule(format) {
    if (state.loadStatus !== 'ready' || !state.activeBatchId || !state.assignments.length) return;
    if (format === 'print') {
      renderOfficialPrintView();
      window.print();
    } else if (format === 'excel' || format === 'pdf') {
      showToast(format === 'excel' ? 'Mengunduh jadwal kuliah format Excel (.xlsx)...' : 'Menyiapkan PDF jadwal resmi UIR...', 'info');
      window.location.href = `${API_BASE}/schedules/batches/${state.activeBatchId}/export/${format}`;
    }
  }

  const radioValue = (id) => get(id).querySelector('input:checked')?.value ?? '';
  const setRadio = (id, value) => get(id).querySelectorAll('input').forEach((input) => { input.checked = input.value === value; });
  const SCHEDULE_FILTER_IDS = ["filterSemester", "filterKelas", "filterDosen", "filterRuangan", "filterQuery"];

  function resetScheduleFilters() {
    SCHEDULE_FILTER_IDS.forEach((id) => { get(id).value = ""; });
    setRadio('filterTipe', '');
    state.pagination.schedule.page = 1;
    syncClearButtons();
  }

  function setViewMode(mode) {
    state.viewMode = mode === "table" ? "table" : "calendar";
    writeStorage(STORAGE_KEYS.viewMode, state.viewMode);
    syncViewMode();
    renderSchedule();
  }

  function syncViewMode() {
    for (const [mode, id] of [['table', 'viewModeTableBtn'], ['calendar', 'viewModeCalendarBtn']]) {
      const active = state.viewMode === mode;
      get(id).classList.toggle('active', active);
      get(id).setAttribute('aria-pressed', String(active));
    }
  }

  function saveScheduleFilters() {
    const payload = {
      semester: get("filterSemester")?.value || "",
      kelas: get("filterKelas")?.value || "",
      dosen: get("filterDosen")?.value || "",
      ruangan: get("filterRuangan")?.value || "",
      tipe: radioValue('filterTipe'),
      q: get("filterQuery")?.value || "",
    };
    writeStorage(`${STORAGE_KEYS.filters}_${state.activeWorkspaceId}`, JSON.stringify(payload));
  }

  function restoreScheduleFilters() {
    if (state.filtersRestored) return;
    state.filtersRestored = true;
    const raw = readStorage(`${STORAGE_KEYS.filters}_${state.activeWorkspaceId}`);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw);
      const setIfValid = (id, val) => {
        const el = get(id);
        if (!el || val === undefined || val === null) return;
        if (el.tagName === "SELECT") {
          if (Array.from(el.options).some((o) => o.value === val)) el.value = val;
        } else {
          el.value = val;
        }
      };
      setIfValid("filterSemester", saved.semester);
      setIfValid("filterKelas", saved.kelas);
      setIfValid("filterDosen", saved.dosen);
      setIfValid("filterRuangan", saved.ruangan);
      setRadio('filterTipe', ['Teori', 'Praktikum'].includes(saved.tipe) ? saved.tipe : '');
      setIfValid("filterQuery", saved.q);
      syncClearButtons();
    } catch {}
  }

  // ---------------- Data Loading ----------------
  function auditInterval(row) {
    const toMinutes = (value) => {
      const match = /^(\d{1,2}):([0-5]\d)(?::00)?$/.exec(value || "");
      return match && Number(match[1]) < 24 ? Number(match[1]) * 60 + Number(match[2]) : null;
    };
    const start = toMinutes(row?.jam_mulai);
    const end = toMinutes(row?.jam_selesai);
    const day = row?.hari?.trim().toLowerCase();
    return day && start !== null && end !== null && start < end ? { day, start, end } : null;
  }

  function overlaps(a, b) {
    return a.day === b.day && a.start < b.end && b.start < a.end;
  }

  function roomIsLab(room) {
    return /praktikum|lab/i.test(room?.kategori || "") || /lab/i.test(room?.kode_ruangan || "");
  }

  function hasNumber(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0;
  }

  function sessionFields(item) {
    const ts = item.timeslot || {};
    return {
      'Mata kuliah': item.course?.nama_mk, 'Kode mata kuliah': item.course?.kode_mk,
      Kelas: item.academic_class?.nama_kelas, Semester: item.academic_class?.semester,
      Dosen: item.lecturer?.nama_dosen, Ruangan: item.room?.kode_ruangan, Gedung: item.room?.gedung,
      Hari: ts.hari, Waktu: `${ts.jam_mulai || '—'}–${ts.jam_selesai || '—'}`,
      'Tipe sesi': item.tipe_pertemuan ?? 'Sesi jadwal lama', SKS: sessionCredits(item),
    };
  }

  function sessionCredits(item) {
    return item.tipe_pertemuan === 'Praktikum' ? item.course?.sks_praktikum
      : item.tipe_pertemuan === 'Teori' ? item.course?.sks_teori : item.course?.total_sks;
  }

  function computeBatchAudit(items, snapshot) {
    const rules = Object.fromEntries(Object.keys(HC_LABELS).map((key) => [key, { findings: [], missing: "" }]));
    rules["HC-00_unassigned"].missing = "Hasil tersimpan tidak memuat daftar sesi yang wajib dijadwalkan.";
    const sessions = items.map((item) => ({ item, time: auditInterval(item.timeslot) }));
    const missingSessionData = "Sebagian sesi tidak memiliki data yang cukup untuk diperiksa.";

    const conflicts = [
      ["HC-01_lecturer_conflict", "lecturer", "nama_dosen"],
      ["HC-02_room_conflict", "room", "kode_ruangan"],
      ["HC-03_class_conflict", "academic_class", "nama_kelas"],
    ];
    for (const [key, field, name] of conflicts) {
      const rule = rules[key];
      const groups = new Map();
      for (const { item, time } of sessions) {
        const resource = item[field];
        if (!time || resource?.id == null) {
          rule.missing = missingSessionData;
          continue;
        }
        const group = `${time.day}:${resource.id}`;
        const previous = groups.get(group) || [];
        for (const other of previous) {
          if (overlaps(time, other.time)) rule.findings.push({ fields: { 'Sumber bentrok': resource[name] }, items: [other.item, item] });
        }
        previous.push({ time, item });
        groups.set(group, previous);
      }
    }

    function check(key, complete, finding) {
      if (!complete) rules[key].missing = missingSessionData;
      else if (finding) rules[key].findings.push(finding);
    }
    for (const { item, time } of sessions) {
      const { course, academic_class: cls, room, timeslot } = item;
      const finding = (fields) => ({ fields, items: [item] });
      check("HC-04_capacity_deficit", hasNumber(cls?.jumlah_mahasiswa) && hasNumber(room?.kapasitas),
        cls?.jumlah_mahasiswa > room?.kapasitas && finding({ 'Jumlah mahasiswa': cls.jumlah_mahasiswa, 'Kapasitas ruang': room.kapasitas }));
      const lab = item.tipe_pertemuan ? item.tipe_pertemuan === 'Praktikum' : course?.sks_praktikum > 0;
      check("HC-05_room_category_mismatch", hasNumber(course?.sks_praktikum) && Boolean(roomIsLab(room) || room?.kategori?.trim()),
        lab !== roomIsLab(room) && finding({ 'Ruang yang diwajibkan': lab ? 'Laboratorium' : 'Ruang teori', 'Kategori ruang aktual': room?.kategori }));
      const credits = sessionCredits(item);
      const expectedSlot = item.tipe_pertemuan === 'Praktikum' && credits === 1 ? 2 : credits;
      check("HC-06_duration_mismatch", hasNumber(credits) && hasNumber(timeslot?.sks),
        expectedSlot !== timeslot?.sks && finding({ 'Bobot sesi (SKS)': credits, 'Slot yang dibutuhkan': expectedSlot, 'Bobot slot aktual': timeslot?.sks }));
      check("HC-07_rest_hour_violation", Boolean(time), time && time.start < 779 && time.end > 731 && finding({ 'Jam istirahat': '12:11–12:59' }));
    }

    const availability = [
      ["HC-08_room_blockade_violation", snapshot.room_blocks, snapshot.room_blocks_complete, "room", "room_id", "ruang diblokir"],
      ["HC-09_lecturer_unavailability", snapshot.lecturer_unavailability?.filter((p) => p.tipe?.toLowerCase() !== "preferred"), snapshot.lecturer_preferences_complete, "lecturer", "lecturer_id", "dosen berhalangan"],
    ];
    for (const [key, entries, complete, field, idField, reason] of availability) {
      const rule = rules[key];
      if (complete !== true || !Array.isArray(entries)) rule.missing = "Daftar aturan acuan workspace tidak lengkap atau tidak tersimpan.";
      if (sessions.some(({ item, time }) => !time || item[field]?.id == null)) rule.missing ||= missingSessionData;
      for (const entry of entries || []) {
        const time = auditInterval(entry);
        if (!time || entry[idField] == null) {
          rule.missing = "Sebagian aturan acuan workspace tidak memiliki waktu atau identitas yang lengkap.";
          continue;
        }
        for (const session of sessions) {
          if (session.time && String(session.item[field]?.id) === String(entry[idField]) && overlaps(time, session.time)) {
            rule.findings.push({ fields: { Aturan: reason, 'Hari aturan': entry.hari, 'Waktu aturan': `${entry.jam_mulai}–${entry.jam_selesai}`, Keterangan: entry.keterangan }, items: [session.item] });
          }
        }
      }
    }
    return rules;
  }

  function mapScheduleItemToAssignment(item) {
    const course = item.course || {};
    const cls = item.academic_class || {};
    const lec = item.lecturer || {};
    const room = item.room || {};
    const ts = item.timeslot || {};

    return {
      task_id: item.id,
      penugasan_id: `ASG-${item.id}`,
      course_id: course.id,
      kode_mk: course.kode_mk || "-",
      nama_mk: course.nama_mk || "-",
      semester: cls.semester ?? course.semester ?? 1,
      nama_kelas: cls.nama_kelas || "-",
      dosen_pengampu: lec.nama_dosen || "-",
      lecturer_id: lec.id,
      class_id: cls.id,
      kode_ruangan: room.kode_ruangan || "-",
      gedung: room.gedung || "-",
      kapasitas_ruangan: room.kapasitas ?? "-",
      room_id: room.id,
      hari: ts.hari || "-",
      jam_mulai: ts.jam_mulai || "00:00",
      jam_selesai: ts.jam_selesai || "00:00",
      durasi_menit: ts.durasi_menit || 0,
      sks: sessionCredits(item) ?? null,
      timeslot_id: ts.id,
      tipe_pertemuan: item.tipe_pertemuan ?? (!hasNumber(course.sks_praktikum) ? "Tidak diketahui" : course.sks_praktikum > 0 ? "Praktikum" : "Teori"),
      is_manual_edited: Boolean(item.is_manual_edited),
    };
  }

  async function loadPortalData() {
    const revision = ++state.loadRevision;
    const activeWs = getActiveWorkspace();
    state.loadStatus = "loading";
    if (activeWs) renderResultPages();
    else publishView();

    try {
      const [batches, rawCourses, rawRooms, rawLecturers, rawClasses, rawRoomBlocks, rawAssignments, prodiWorkspace, deletedIds] = await Promise.all([
        apiFetch("/schedules/batches"),
        apiFetch(workspaceCatalogUrl("/courses/")),
        apiFetch(workspaceCatalogUrl("/rooms/")),
        apiFetch(workspaceCatalogUrl("/lecturers/")),
        apiFetch("/classes"),
        apiFetch(workspaceCatalogUrl("/rooms/blocks/all")).catch(() => null),
        apiFetch("/schedules/assignment-catalog"),
        apiFetch("/import/prodi-workspace"),
        apiFetch("/workspaces/deleted"),
      ]);

      const prefLists = await Promise.all(
        (rawLecturers || []).map((l) => apiFetch(`/lecturers/${l.id}/preferences`).catch(() => null))
      );
      if (revision !== state.loadRevision || lifecycle.signal.aborted) return;

      state.batches = Array.isArray(batches) ? batches : [];

      const backendRooms = (rawRooms || []).map((r) => ({
        ...r,
        is_lab: (r.kategori || "").toLowerCase().includes("lab") || (r.kategori || "").toLowerCase().includes("praktikum"),
      }));
      const roomById = new Map(backendRooms.map((r) => [r.id, r]));
      const backendRoomBlocks = (rawRoomBlocks || []).map((b) => {
        const rm = roomById.get(b.room_id);
        return { ...b, kode_ruangan: rm ? rm.kode_ruangan : `Room #${b.room_id}` };
      });
      const lecturerById = new Map((rawLecturers || []).map((l) => [l.id, l]));
      const backendLecturerPrefs = prefLists.flat().filter(Boolean).map((p) => {
        const lec = lecturerById.get(p.lecturer_id);
        const templateRule = prodiWorkspace?.snapshot.lecturer_unavailability.find((rule) => rule.id === p.id);
        return { ...p, nama_dosen: lec ? lec.nama_dosen : `Dosen #${p.lecturer_id}`, keterangan: templateRule?.keterangan || "" };
      });

      state.backendMaster = {
        courses: rawCourses || [],
        rooms: backendRooms,
        lecturers: rawLecturers || [],
        classes: rawClasses || [],
        assignments_input: rawAssignments,
        room_blocks: backendRoomBlocks,
        room_blocks_complete: Array.isArray(rawRoomBlocks),
        lecturer_unavailability: backendLecturerPrefs,
        lecturer_preferences_complete: prefLists.every(Array.isArray),
      };

      removeStoredWorkspaces(deletedIds);
      if (!state.workspaces.length && readStorage(STORAGE_KEYS.workspaces) === null && !deletedIds.includes('ws-default-ganjil')) {
        const defaultBatch = state.batches.find((batch) => !batch.workspace_id && batch.semester_akademik === "Ganjil");
        const snapshot = { ...buildBackendMasterForType("Ganjil", state.backendMaster), assignments_input: [] };
        state.workspaces.push({
          id: "ws-default-ganjil",
          name: "Projek Utama (Ganjil)",
          type: "Ganjil",
          tahun_akademik: defaultBatch?.tahun_ajaran || "2026/2027",
          activeBatchId: defaultBatch ? defaultBatch.id : null,
          importedFrom: null,
          snapshot,
        });
        saveWorkspacesToStorage();
      }
      if (prodiWorkspace && !state.workspaces.some((workspace) => workspace.id === prodiWorkspace.id) &&
          readStorage('sipma_prodi_workspace_added') !== '1') {
        state.workspaces.push(prodiWorkspace);
        saveWorkspacesToStorage();
        writeStorage('sipma_prodi_workspace_added', '1');
      }

      state.loadStatus = "ready";
      if (activeWs && deletedIds.includes(activeWs.id)) {
        showWorkspaceLanding();
        showToast("Workspace ini sudah dihapus.", "warning");
        return;
      }
      if (!activeWs) {
        publishView();
        return;
      }

      const activeBatch = findWorkspaceBatch(activeWs);
      state.activeBatchId = activeBatch?.id ?? null;
      state.assignments = Array.isArray(activeBatch?.items) ? activeBatch.items.map(mapScheduleItemToAssignment) : [];

      if (!activeWs.snapshot) {
        activeWs.snapshot = { ...buildBackendMasterForType(activeWs.type, state.backendMaster), assignments_input: [] };
      }

      state.overview = {
        batch: activeBatch,
      };

      refreshWorkspaceInputs();
    } catch (err) {
      if (revision !== state.loadRevision || lifecycle.signal.aborted) return;
      state.loadStatus = "error";
      showToast(`Gagal memuat data portal: ${err.message}`, "error");
      if (activeWs) renderResultPages();
      else publishView();
    } finally {
      if (activeWs && revision === state.loadRevision) updateWizardStatus();
    }
  }

  function renderResultPages() {
    const batch = state.loadStatus === "ready" ? state.overview?.batch : null;
    get("activeScheduleSubtitle").textContent = batch?.nama || "Jadwal perkuliahan di workspace ini.";
    renderSchedule();
    renderResultsSummary();
    renderDashboard();
    publishView();
    if (batch) renderOfficialPrintView();
    updateWizardStatus();
  }

  const assignmentKey = (a) => `${a.course_id}:${a.class_id}`;
  const manualRows = (rows) => rows.filter((row) => row.origin === "manual");

  function assignmentReferenceIssue(a, master) {
    const course = master.courses.find((row) => row.id === a.course_id);
    const cls = master.classes.find((row) => row.id === a.class_id);
    if (!course) return "Mata kuliah belum tersedia di workspace ini.";
    if (!cls) return "Kelas tidak tersedia di workspace ini.";
    if (cls.semester !== course.semester) return "Semester kelas tidak cocok dengan mata kuliah.";
    if (!master.lecturers.some((row) => row.id === a.lecturer_id)) return "Dosen tidak tersedia di workspace ini.";
    return "";
  }

  function assignmentIssue(a, master) {
    const issue = assignmentReferenceIssue(a, master);
    if (issue) return issue;
    const course = master.courses.find((row) => row.id === a.course_id);
    const cls = master.classes.find((row) => row.id === a.class_id);
    const fits = (lab) => master.rooms.some((room) => room.kapasitas >= cls.jumlah_mahasiswa && roomIsLab(room) === lab);
    if ((!course.sks_teori && !course.sks_praktikum) || (course.sks_teori > 0 && !fits(false)) || (course.sks_praktikum > 0 && !fits(true))) {
      return "Belum ada ruangan dengan jenis dan kapasitas yang sesuai.";
    }
    return "";
  }

  function refreshWorkspaceInputs() {
    const workspace = getActiveWorkspace();
    const snapshot = workspace.snapshot;
    const catalog = buildBackendMasterForType(workspace.type, state.backendMaster);
    const selected = (key) => (snapshot[key] || []).flatMap((row) => {
      const current = catalog[key].find((item) => item.id === row.id);
      if (!current) return [];
      return [{ ...row, ...current, ...(key === "courses" ? {
        nama_inggris: row.nama_inggris, kategori_kurikulum: row.kategori_kurikulum,
        rumpun_peminatan: row.rumpun_peminatan, prasyarat: row.prasyarat,
      } : {}) }];
    });
    const master = {
      ...catalog, ...snapshot,
      courses: selected("courses"),
      rooms: selected("rooms"),
      classes: catalog.classes,
      lecturers: catalog.lecturers,
      assignments_input: (snapshot.assignments_input || []).map((row) => {
        const course = catalog.courses.find((c) => c.id === row.course_id);
        const cls = catalog.classes.find((c) => c.id === row.class_id);
        const lecturer = catalog.lecturers.find((d) => d.id === row.lecturer_id);
        return { ...row, id: assignmentKey(row), kode_mk: course?.kode_mk || "-", nama_mk: course?.nama_mk || "Tidak tersedia",
          semester: cls?.semester, kelas: cls?.nama_kelas || "-", dosen_pengampu: lecturer?.nama_dosen || "Tidak tersedia" };
      }),
    };
    state.overview.master = master;
    state.overview.audit = state.assignments.length ? computeBatchAudit(state.overview.batch.items, master) : null;
    populateFilterOptions();
    restoreScheduleFilters();
    renderResultPages();
    renderWizardAllSteps();
  }

  function updateInputSnapshot(updater) {
    if (!getActiveWorkspace() || state.loadStatus !== "ready" || state.pendingWrites) return false;
    mutateActiveWorkspaceSnapshot(updater);
    refreshWorkspaceInputs();
    return true;
  }

  function saveWorkspaceRule(kind, prefix, fields, reset) {
    const value = (suffix) => get(`${prefix}${suffix}`).value;
    const editingId = value("EditingId");
    const start = value("Mulai");
    const end = value("Selesai");
    if (start >= end) return showToast("Jam selesai harus setelah jam mulai.", "error");
    const rule = { ...fields, id: editingId || `rule-${Date.now()}`, hari: value("Hari"), jam_mulai: start, jam_selesai: end, keterangan: value("Ket").trim(), origin: 'manual' };
    if (updateInputSnapshot((snap) => {
      snap[kind] = [...(snap[kind] || []).filter((row) => String(row.id) !== editingId), rule];
    })) reset();
  }

  function renderDashboard() {
    const notice = get("dashboardNotice");
    const { master, batch } = state.overview || {};
    const ready = state.loadStatus === "ready" && master;
    notice.hidden = Boolean(ready);
    get("dashboardSections").hidden = !ready;
    if (!ready) {
      renderResultNotice(notice, resultNotice());
      return;
    }
    get("dashboardInputs").textContent = [
      ["mata kuliah", master.courses], ["ruangan", master.rooms], ["penugasan", master.assignments_input],
    ].map(([label, rows]) => `${rows.length} ${label} (${rows.length - manualRows(rows).length} impor)`).join(" · ");
    const labels = ['Mata Kuliah', 'Ruangan & Lab', 'Penugasan', 'Blokir Ruangan', 'Dosen Berhalangan', 'Optimasi'];
    get('dashboardSteps').innerHTML = labels.map((label, index) => {
      const complete = state.wizard.completedSteps.has(index + 1);
      return `<li class="${complete ? 'is-complete' : ''}"><span class="step-index">${index + 1}</span><strong>${esc(label)}</strong><small>${complete ? 'Selesai' : 'Belum selesai'}</small></li>`;
    }).join('');
    const last = getActiveWorkspace().lastSolve ?? (batch?.solver_status ? {
      status: batch.solver_status, duration: batch.solve_time_seconds, date: batch.created_at,
    } : null);
    const date = last?.date && new Date(last.date.replace(' ', 'T'));
    get('dashboardSolver').innerHTML = last ? `<dl class="dashboard-facts">${[
      ['Status solver', last.status], ['Durasi', formatDuration(last.duration)],
      ['Tanggal solving', date && Number.isFinite(date.getTime()) ? date.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' }) : 'Tidak tercatat'],
    ].map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`
      : '<p class="audit-description">Belum pernah dilakukan solving.</p>';
  }

  const IMPORT_TYPES = {
    courses: { title: "Mata Kuliah", key: (row) => row.id, label: (row) => `${row.kode_mk} · ${row.nama_mk} — Semester ${row.semester}` },
    rooms: { title: "Ruangan & Lab", key: (row) => row.id, label: (row) => `${row.kode_ruangan} · ${row.gedung} — ${row.kategori} (${row.kapasitas} kursi)` },
    assignments_input: { title: "Penugasan", key: assignmentKey },
    room_blocks: { title: "Blokir Ruangan", key: (row) => `${row.room_id}:${row.hari}:${row.jam_mulai}:${row.jam_selesai}`,
      label: (row) => `${row.kode_ruangan} · ${row.hari}, ${row.jam_mulai}–${row.jam_selesai} · ${row.keterangan || 'Ruang diblokir'}` },
    lecturer_unavailability: { title: "Aturan Dosen Berhalangan", key: (row) => `${row.lecturer_id}:${row.hari}:${row.jam_mulai}:${row.jam_selesai}`,
      label: (row) => `${row.nama_dosen} · ${row.hari}, ${row.jam_mulai}–${row.jam_selesai} · ${row.keterangan || 'Dosen berhalangan'}` },
  };

  function openImportModal(kind, opener) {
    if (state.loadStatus !== "ready" || state.pendingWrites) return;
    const workspace = getActiveWorkspace();
    const config = IMPORT_TYPES[kind];
    const catalog = buildBackendMasterForType(workspace.type, state.backendMaster);
    const master = state.overview.master;
    const assignments = kind === "assignments_input";
    const alreadyAdded = new Map(master[kind].map((row) => [config.key(row), row]));
    const importIssue = (row, target) => assignments ? assignmentReferenceIssue(row, target)
      : kind === 'room_blocks' && !target.rooms.some((room) => room.id === row.room_id) ? 'Impor ruang ini terlebih dahulu.' : '';
    const dialog = get("workspaceImportDialog");
    const form = get("workspaceImportForm");
    const choices = get("importChoices");
    const submit = get("importSubmit");
    const search = get("importSearch");
    const selectionCount = get("importSelectionCount");
    const selectAll = get("importSelectAll");
    const source = get("importSource");
    const semester = get("importSemester");
    const empty = get("importEmpty");
    let list = [];
    get("importTitle").textContent = `Impor ${config.title}`;
    search.value = "";
    get("importAssignmentFilters").hidden = !assignments;
    dialog.classList.toggle('assignment-import', assignments);
    if (assignments) {
      source.innerHTML = `<option value="">Katalog acuan (${esc(workspace.type)})</option>` + state.workspaces
        .map((ws) => `<option value="${esc(ws.id)}">${esc(ws.name)} (${esc(ws.type)} ${esc(ws.tahun_akademik)})${ws === workspace ? ' — aktif' : ''}</option>`).join("");
    }

    const available = () => [...choices.querySelectorAll(".import-choice:not([hidden]) input:enabled")];
    const pickedInputs = () => available().filter((input) => input.checked);
    const sync = () => {
      const count = pickedInputs().length;
      submit.disabled = !count;
      selectAll.disabled = !available().some((input) => !input.checked);
      selectionCount.textContent = `${count} dipilih · ${master[kind].length - manualRows(master[kind]).length} sudah diimpor`;
    };
    const filterChoices = () => {
      const query = search.value.trim().toLowerCase();
      const period = assignments ? semester.value : "";
      [...choices.children].forEach((entry, index) => {
        entry.hidden = (Boolean(period) && period !== String(list[index].semester)) || !list[index].label.toLowerCase().includes(query);
        if (entry.hidden) {
          const input = entry.querySelector('input:enabled');
          if (input) input.checked = false;
        }
      });
      empty.hidden = [...choices.children].some((entry) => !entry.hidden);
      get('importEmptyText').textContent = list.length ? "Tidak ada data yang cocok dengan filter."
        : "Belum ada data di sumber ini. Pilih sumber lain atau tambahkan data terlebih dahulu.";
      choices.closest('.import-results').scrollTop = 0;
      sync();
    };
    const renderChoices = () => {
      const snapshot = assignments && state.workspaces.find((ws) => ws.id === source.value)?.snapshot;
      const candidates = assignments && source.value ? (snapshot?.assignments_input || [])
        : assignments ? catalog[kind] : [...catalog[kind], ...master[kind]];
      const rows = [...new Map(candidates.map((row) => [config.key(row), row])).values()]
        .filter((row) => kind !== 'lecturer_unavailability' || row.tipe?.toLowerCase() !== 'preferred');
      const courseById = new Map([...(snapshot?.courses || []), ...state.backendMaster.courses].map((row) => [row.id, row]));
      const lecturerById = new Map([...(snapshot?.lecturers || []), ...state.backendMaster.lecturers].map((row) => [row.id, row]));
      const classById = new Map(state.backendMaster.classes.map((row) => [row.id, row]));
      list = rows.map((row) => {
        const existing = alreadyAdded.get(config.key(row));
        const conflict = assignments && existing && existing.lecturer_id !== row.lecturer_id;
        const imported = Boolean(existing && !conflict && existing.origin !== "manual");
        const issue = importIssue(row, master);
        const course = courseById.get(row.course_id);
        const cls = classById.get(row.class_id);
        const lecturer = lecturerById.get(row.lecturer_id);
        const label = config.label ? config.label(row) : [course ? `${course.kode_mk} · ${course.nama_mk}` : "Mata kuliah tidak tersedia",
          cls?.nama_kelas || "Kelas tidak tersedia", lecturer?.nama_dosen || "Dosen tidak tersedia"].join(" · ");
        return { row, label, semester: cls?.semester ?? course?.semester, imported, issue, existing, conflict };
      });
      if (assignments) {
        const periods = [...new Set(list.map((entry) => entry.semester).filter(Number.isInteger))].sort((a, b) => a - b);
        semester.innerHTML = `<option value="">Semua</option>` + periods.map((s) => `<option value="${s}">Semester ${s}</option>`).join("");
        semester.disabled = !periods.length;
      }
      choices.innerHTML = list.map(({ label, semester: period, imported, issue, existing, conflict }, index) => {
        const status = imported ? "Sudah diimpor" : conflict ? "MK dan kelas ini sudah ditugaskan ke dosen lain."
          : existing ? "Sudah diinput" : issue || (assignments ? "Siap diimpor" : "");
        const statusClass = conflict || (!existing && issue) ? 'import-status-blocked' : !existing && assignments ? 'import-status-ready' : '';
        return `<div class="import-choice${imported ? ' is-imported' : ''}"><label>
          <input type="checkbox" name="entry" value="${index}" ${existing || issue ? "disabled" : ""} ${imported ? "checked hidden" : ""}>
          ${imported ? '<svg class="import-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>' : ''}
          <span><strong>${esc(label)}</strong>${status ? `<small class="${statusClass}">${period ? `Semester ${period} · ` : ''}${esc(status)}</small>` : ""}</span>
        </label></div>`;
      }).join("");
      filterChoices();
    };
    source.onchange = renderChoices;
    semester.onchange = filterChoices;
    search.oninput = filterChoices;
    renderChoices();
    selectAll.onclick = () => {
      for (const input of available()) input.checked = true;
      sync();
    };
    form.onchange = sync;
    form.onsubmit = (event) => {
      event.preventDefault();
      const picked = pickedInputs().map((input) => list[Number(input.value)].row);
      if (!picked.length || workspace !== getActiveWorkspace()) return;
      const target = state.overview.master;
      const keys = new Set(target[kind].map(config.key));
      if (picked.some((row) => keys.has(config.key(row)) || importIssue(row, target))) {
        dialog.close();
        return showToast("Data workspace berubah. Buka kembali dialog impor untuk melihat pilihan terbaru.", "warning");
      }
      if (updateInputSnapshot((snap) => { snap[kind] = [...(snap[kind] || []), ...picked.map((row) => ({ ...row, origin: "import" }))]; })) {
        dialog.close();
        showToast(`${picked.length} data berhasil diimpor.`, "success");
      }
    };
    dialog.onclose = () => opener.focus();
    dialog.showModal();
    search.focus();
  }

  function renderPaginationBar(barId, pageState, totalItems, sizeOptions, onRender) {
    const bar = get(barId);
    if (!bar) return;
    if (totalItems === 0) {
      bar.style.display = "none";
      bar.innerHTML = "";
      return;
    }
    bar.style.display = "flex";
    const pageSize = pageState.pageSize === 0 ? totalItems : pageState.pageSize;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    if (pageState.page > totalPages) pageState.page = totalPages;
    if (pageState.page < 1) pageState.page = 1;

    const startIdx = (pageState.page - 1) * pageSize;
    const endIdx = Math.min(totalItems, startIdx + pageSize);

    bar.innerHTML = `
      <div>Menampilkan <strong>${startIdx + 1}-${endIdx}</strong> dari <strong>${totalItems}</strong> data</div>
      <div class="pagination-controls">
        <label style="font-size:12px; color:var(--text-secondary);">Per halaman:</label>
        <select class="select-control page-size-select" aria-label="Jumlah baris per halaman">
          ${sizeOptions
            .map(
              (sz) =>
                `<option value="${sz}" ${pageState.pageSize === sz ? "selected" : ""}>${sz === 0 ? "Semua" : sz}</option>`
            )
            .join("")}
        </select>
        <button type="button" class="page-btn page-prev" ${pageState.page <= 1 ? "disabled" : ""}>Sebelumnya</button>
        <span style="padding:0 6px; font-weight:600;">Hal ${pageState.page} / ${totalPages}</span>
        <button type="button" class="page-btn page-next" ${pageState.page >= totalPages ? "disabled" : ""}>Berikutnya</button>
      </div>
    `;

    bar.querySelector(".page-size-select").addEventListener("change", (e) => {
      pageState.pageSize = Number(e.target.value);
      pageState.page = 1;
      onRender();
    });
    bar.querySelector(".page-prev").addEventListener("click", () => {
      if (pageState.page > 1) {
        pageState.page -= 1;
        onRender();
      }
    });
    bar.querySelector(".page-next").addEventListener("click", () => {
      if (pageState.page < totalPages) {
        pageState.page += 1;
        onRender();
      }
    });
  }

  // ---------------- Schedule View & Filtering ----------------
  function populateFilterOptions() {
    const ov = state.overview;
    if (!ov || !ov.master) return;
    const results = state.assignments;

    // Dynamic semesters from current schedule (fallback to 1..8)
    const semSel = get("filterSemester");
    const prevSem = semSel.value;
    const semSet = new Set(state.assignments.map((a) => a.semester));
    const semList = semSet.size > 0 ? Array.from(semSet).sort((a, b) => a - b) : [1, 2, 3, 4, 5, 6, 7, 8];
    semSel.innerHTML =
      `<option value="">Semua Semester</option>` +
      semList.map((s) => `<option value="${s}">Semester ${s}</option>`).join("");
    if (semList.map(String).includes(prevSem)) semSel.value = prevSem;

    const kelasSel = get("filterKelas");
    const prevKelas = kelasSel.value;
    const uniqueClasses = Array.from(
      new Set((results.length ? results : ov.master.classes).map((row) => row.nama_kelas))
    ).sort();
    kelasSel.innerHTML =
      `<option value="">Semua Kelas (${uniqueClasses.length})</option>` +
      uniqueClasses.map((cls) => `<option value="${esc(cls)}">Kelas ${esc(cls)}</option>`).join("");
    if (uniqueClasses.includes(prevKelas)) kelasSel.value = prevKelas;

    const dosenSel = get("filterDosen");
    const prevDosen = dosenSel.value;
    const uniqueLecturers = Array.from(
      new Set(results.length ? results.map((row) => row.dosen_pengampu) : ov.master.lecturers.map((row) => row.nama_dosen))
    ).sort();
    dosenSel.innerHTML =
      `<option value="">Semua Dosen (${uniqueLecturers.length})</option>` +
      uniqueLecturers.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("");
    if (uniqueLecturers.includes(prevDosen)) dosenSel.value = prevDosen;

    const ruangSel = get("filterRuangan");
    const prevRuang = ruangSel.value;
    const rooms = [...new Map((results.length ? results : ov.master.rooms)
      .map((room) => [room.kode_ruangan, room])).values()].sort((a, b) => a.kode_ruangan.localeCompare(b.kode_ruangan));
    ruangSel.innerHTML =
      `<option value="">Semua Ruangan (${rooms.length})</option>` +
      rooms.map((r) => `<option value="${esc(r.kode_ruangan)}">${esc(r.kode_ruangan)} (${esc(r.gedung)})</option>`).join("");
    if (rooms.some((r) => r.kode_ruangan === prevRuang)) ruangSel.value = prevRuang;
  }

  function getFilteredAssignments() {
    const sem = get("filterSemester").value;
    const kelas = get("filterKelas").value;
    const dosen = get("filterDosen").value;
    const ruang = get("filterRuangan").value;
    const tipe = radioValue('filterTipe');
    const q = (get("filterQuery").value || "").trim().toLowerCase();

    return state.assignments.filter((a) => {
      if (sem && String(a.semester) !== String(sem)) return false;
      if (kelas && a.nama_kelas !== kelas) return false;
      if (dosen && a.dosen_pengampu !== dosen) return false;
      if (ruang && a.kode_ruangan !== ruang) return false;
      if (tipe && a.tipe_pertemuan.toLowerCase() !== tipe.toLowerCase()) return false;
      if (q) {
        const hay = `${a.nama_mk} ${a.kode_mk} ${a.dosen_pengampu} ${a.nama_kelas} ${a.kode_ruangan}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderSchedule() {
    const calBox = get("scheduleCalendarContainer");
    const tblBox = get("scheduleTableContainer");
    const notice = resultNotice();

    if (notice) {
      calBox.style.display = "block";
      tblBox.style.display = "none";
      get("scheduleTableBody").replaceChildren();
      renderOfficialPrintView([]);
      calBox.innerHTML = `<div class="empty-state-box"></div>`;
      renderResultNotice(calBox.firstElementChild, notice);
      return;
    }

    saveScheduleFilters();
    const items = getFilteredAssignments();

    if (state.viewMode === "calendar") {
      calBox.style.display = "grid";
      tblBox.style.display = "none";
      renderScheduleCalendar(items);
    } else {
      calBox.style.display = "none";
      tblBox.style.display = "block";
      renderScheduleTable(items);
    }
  }

  function resultNotice() {
    if (state.loadStatus === "loading") return ["Memuat workspace…"];
    if (state.loadStatus === "error") return ["Gagal memuat hasil jadwal", "Coba muat kembali data workspace.", "retry"];
    if (state.assignments.length) return null;
    if (getActiveWorkspace()?.activeBatchId && !Array.isArray(state.overview?.batch?.items)) {
      return ["Hasil tersimpan tidak tersedia", "Data untuk jadwal ini tidak ditemukan atau belum lengkap.", "retry"];
    }
    return ["Belum ada sesi terjadwal", "Buat jadwal untuk melihat hasilnya di workspace ini.", "create"];
  }

  function renderResultNotice(element, [title, description, action]) {
    element.innerHTML = `<h3>${esc(title)}</h3>${description ? `<p>${esc(description)}</p>` : ""}`;
    if (!action) return;
    const button = document.createElement("button");
    button.className = "btn btn-primary btn-sm";
    button.type = "button";
    button.textContent = action === "retry" ? "Muat Ulang" : "Buat Jadwal";
    button.addEventListener("click", action === "retry" ? loadPortalData : () => switchTab("buat-jadwal", { focus: true }));
    element.append(button);
  }

  function renderResultsSummary() {
    const notice = resultNotice();
    const noticeEl = get("resultsSummaryNotice");
    const panels = ["scheduleStatsPanel", "scheduleAuditPanel", "scheduleSummaryData"];
    panels.forEach((id) => { get(id).hidden = Boolean(notice); });
    noticeEl.hidden = !notice;
    if (notice) {
      renderResultNotice(noticeEl, notice);
      return;
    }

    const { batch, audit } = state.overview;
    const items = state.assignments;
    const theories = items.filter((item) => item.tipe_pertemuan === "Teori").length;
    const practicals = items.filter((item) => item.tipe_pertemuan === 'Praktikum');
    const unknownType = items.length - theories - practicals.length;
    const unique = (field) => new Set(items.map((item) => item[field]).filter((id) => id != null)).size;
    const credits = items.every((item) => hasNumber(item.sks)) ? `${items.reduce((sum, item) => sum + item.sks, 0)} SKS` : "Data tidak lengkap";
    const stats = [
      ["Total Sesi", `${items.length} (${theories} teori, ${practicals.length} praktikum${unknownType ? `, ${unknownType} tidak diketahui` : ""})`],
      ["Total SKS Terjadwal", credits],
      ["Dosen / Kelas Terjadwal", `${unique("lecturer_id")} dosen / ${unique("class_id")} kelas`],
      ["Ruangan Terpakai", `${unique("room_id")} ruang`],
    ];
    const solveTime = hasNumber(batch.solve_time_seconds) ? ` (${batch.solve_time_seconds} dtk)` : "";
    get("statsSolverBadge").textContent = `Solver: ${batch.solver_status || "Tidak tersedia"}${solveTime}`;
    get("scheduleStatsGrid").innerHTML = stats.map(([label, value]) =>
      `<div class="gen-summary-item"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join("");

    const counts = { passed: 0, violated: 0, unknown: 0 };
    get("scheduleAuditBreakdown").innerHTML = Object.entries(HC_LABELS).map(([key, label]) => {
      const { findings, missing } = audit[key];
      const status = findings.length ? "violated" : missing ? "unknown" : "passed";
      counts[status] += 1;
      const [badge, text] = {
        violated: ["badge-danger", "Dilanggar"], unknown: ["badge-warning", "Tidak dapat diverifikasi"], passed: ["badge-success", "Lulus"],
      }[status];
      const details = findings.length ? `<button class="btn btn-outline btn-sm" type="button" data-rule="${esc(key)}">Lihat ${findings.length} temuan</button>` : "";
      return `<tr><th scope="row">${esc(label)}</th><td><span class="badge ${badge}">${text}</span></td><td>${details}${missing ? `<div>${esc(missing)}</div>` : ""}${status === "passed" ? "Tidak ada pelanggaran terdeteksi." : ""}</td></tr>`;
    }).join("");
    const statusEl = get("auditStatus");
    statusEl.className = `badge ${counts.violated ? "badge-danger" : counts.unknown ? "badge-warning" : "badge-success"}`;
    statusEl.textContent = `${counts.passed} lulus / ${counts.violated} dilanggar / ${counts.unknown} tidak dapat diverifikasi`;
    get("auditDescription").textContent = "Hasil diperiksa dari seluruh sesi tersimpan. Blokir ruangan dan ketidakhadiran dosen diperiksa terhadap aturan acuan workspace saat ini, bukan salinan historis saat jadwal dibuat.";

    const byDay = DAYS.map((day) => [day, items.filter((item) => item.hari === day).length]);
    const max = Math.max(1, ...byDay.map(([, count]) => count));
    const sorted = [...items].sort((a, b) => DAYS.indexOf(a.hari) - DAYS.indexOf(b.hari) ||
      a.jam_mulai.localeCompare(b.jam_mulai) || a.nama_kelas.localeCompare(b.nama_kelas));
    get('scheduleSummaryData').innerHTML = `
      <section class="card"><div class="card-header"><h3 class="card-title">Distribusi sesi per hari</h3></div>
        <ul class="daily-chart">${byDay.map(([day, count]) => `<li><span>${day}</span><meter min="0" max="${max}" value="${count}" aria-label="${day}: ${count} sesi"></meter><strong>${count}</strong></li>`).join('')}</ul>
      </section>
      <details class="card summary-sheet"><summary>Seluruh data jadwal aktif (${sorted.length} sesi)</summary><div class="table-responsive">
        <table class="campus-table"><thead><tr>${['No', 'Hari', 'Jam', 'Kode MK', 'Mata Kuliah', 'SKS', 'Kelas', 'Dosen Pengampu', 'Ruangan', 'Tipe'].map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
        <tbody>${sorted.map((item, i) => `<tr>${[i + 1, item.hari, `${item.jam_mulai}–${item.jam_selesai}`, item.kode_mk, item.nama_mk, item.sks, item.nama_kelas, item.dosen_pengampu, item.kode_ruangan, item.tipe_pertemuan].map((value) => `<td>${esc(value ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody></table>
      </div></details>`;
  }

  listen(get('scheduleAuditBreakdown'), 'click', (event) => {
    const button = event.target.closest('[data-rule]');
    if (!button) return;
    const rule = button.dataset.rule;
    const definitionList = (fields) => `<dl>${Object.entries(fields).map(([name, value]) => `<div><dt>${esc(name)}</dt><dd>${esc(value ?? 'Tidak tercatat')}</dd></div>`).join('')}</dl>`;
    get('auditFindingsTitle').textContent = HC_LABELS[rule];
    get('auditFindingsBody').innerHTML = state.overview.audit[rule].findings.map(({ fields, items }, i) =>
      `<article><h4>Temuan ${i + 1}</h4>${definitionList(fields)}${items.map((item, j) => `<section><h5>Sesi ${j + 1}</h5>${definitionList(sessionFields(item))}</section>`).join('')}</article>`).join('');
    get('auditFindingsDialog').showModal();
  });

  let modelMetricsStatus = 'idle';
  async function loadModelMetrics() {
    if (modelMetricsStatus !== 'idle') return;
    modelMetricsStatus = 'loading';
    const summary = get('modelWorkbook');
    const dashboard = get('dashboardModelMetrics');
    summary.textContent = dashboard.textContent = 'Memuat metrik workbook…';
    try {
      const sheets = await apiFetch(`/import/model-workbook?sheet=${encodeURIComponent(METRICS_SHEET)}`);
      const sections = parseMetrics(sheets[METRICS_SHEET] ?? []);
      summary.innerHTML = workbookSections(sections, esc) || '<p>Sheet ringkasan kosong.</p>';
      dashboard.innerHTML = dashboardMetrics(sections, esc);
      modelMetricsStatus = 'ready';
    } catch (error) {
      if (lifecycle.signal.aborted) return;
      modelMetricsStatus = 'idle';
      for (const target of [summary, dashboard]) {
        target.innerHTML = `<p>${esc(error.message)}</p><button class="btn btn-outline btn-sm" type="button">Muat Ulang Metrik</button>`;
        listen(target.querySelector('button'), 'click', loadModelMetrics);
      }
    }
  }

  function renderScheduleCalendar(items) {
    const calBox = get("scheduleCalendarContainer");
    if (items.length === 0) {
      calBox.style.display = "block";
      calBox.innerHTML = `<div class="card" style="padding:26px; text-align:center; color:var(--text-muted);">Tidak ada sesi perkuliahan yang cocok dengan filter Anda.</div>`;
      return;
    }
    calBox.style.display = "grid";

    const grouped = {};
    DAYS.forEach((d) => (grouped[d] = []));
    items.forEach((a) => {
      if (!grouped[a.hari]) grouped[a.hari] = [];
      grouped[a.hari].push(a);
    });

    const renderCardHtml = (a, idx) => {
      const isPrak = a.tipe_pertemuan.toLowerCase() === "praktikum";
      return `
        <div class="session-card ${isPrak ? "praktikum" : ""} stagger-item" style="--i:${Math.min(idx, 12)}" data-task-id="${a.task_id}" tabindex="0" role="button">
          <div class="session-time-row">
            <span class="session-time">${esc(a.jam_mulai)} - ${esc(a.jam_selesai)}</span>
            <span class="badge ${isPrak ? "badge-praktikum" : "badge-teori"}">${esc(a.tipe_pertemuan)} &bull; ${esc(a.sks)} SKS</span>
          </div>
          <div class="session-mk">${esc(a.nama_mk)}</div>
          <div class="session-meta">
            <div><strong>Ruang:</strong> ${esc(a.kode_ruangan)} (${esc(a.gedung)})</div>
            <div><strong>Dosen:</strong> ${esc(a.dosen_pengampu)}</div>
          </div>
          <div class="session-tags">
            <span class="tag-chip">Kelas ${esc(a.nama_kelas)}</span>
            <span class="tag-chip">Sem ${esc(a.semester)}</span>
          </div>
        </div>
      `;
    };

    calBox.innerHTML = DAYS.map((day) => {
      const dayItems = grouped[day].sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai));
      let bodyHtml = "";
      if (dayItems.length === 0) {
        bodyHtml = `<div style="text-align:center; color:var(--text-muted); font-size:12.5px; padding:24px 8px;">Tidak ada jadwal kuliah</div>`;
      } else {
        const pagi = dayItems.filter((a) => a.jam_mulai < "12:15");
        const siang = dayItems.filter((a) => a.jam_mulai >= "12:15");
        const pagiHtml = pagi.map((a, idx) => renderCardHtml(a, idx)).join("");
        const siangHtml = siang.map((a, idx) => renderCardHtml(a, pagi.length + idx)).join("");
        const dividerHtml =
          pagi.length > 0 && siang.length > 0
            ? `<div class="rest-divider">Istirahat (12:11 - 12:59)</div>`
            : "";
        bodyHtml = `${pagiHtml}${dividerHtml}${siangHtml}`;
      }

      return `
        <div class="day-column">
          <div class="day-column-header">
            <h3>${day}</h3>
            <span class="day-count-pill">${dayItems.length} sesi</span>
          </div>
          <div class="day-column-body">${bodyHtml}</div>
        </div>
      `;
    }).join("");

    calBox.querySelectorAll(".session-card").forEach((card) => {
      const open = () => {
        const tid = Number(card.dataset.taskId);
        const found = state.assignments.find((x) => x.task_id === tid);
        if (found) openSessionModal(found);
      };
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  function renderScheduleTable(items) {
    const tbody = get("scheduleTableBody");
    if (items.length === 0) {
      tbody.innerHTML = `<tr class="table-empty"><td colspan="7">Tidak ada jadwal yang sesuai dengan filter.</td></tr>`;
      renderPaginationBar("schedulePaginationBar", state.pagination.schedule, 0, [25, 50, 100, 0], renderSchedule);
      return;
    }

    const pState = state.pagination.schedule;
    const pageSize = pState.pageSize === 0 ? items.length : pState.pageSize;
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    if (pState.page > totalPages) pState.page = totalPages;
    const startIdx = (pState.page - 1) * pageSize;
    const pageItems = items.slice(startIdx, startIdx + pageSize);

    tbody.innerHTML = pageItems
      .map((a, idx) => {
        const isPrak = a.tipe_pertemuan.toLowerCase() === "praktikum";
        return `
          <tr style="cursor:pointer;" data-task-id="${a.task_id}">
            <td class="cell-nowrap">${startIdx + idx + 1}</td>
            <td class="cell-nowrap">
              <strong>${esc(a.hari)}</strong>
              <span class="cell-sub">${esc(a.jam_mulai)} - ${esc(a.jam_selesai)} (${esc(a.durasi_menit)} mnt)</span>
            </td>
            <td class="cell-nowrap">
              <strong>${esc(a.kode_ruangan)}</strong>
              <span class="cell-sub">${esc(a.gedung)}</span>
            </td>
            <td>
              <strong>${esc(a.nama_mk)}</strong>
              <span class="cell-sub">${esc(a.kode_mk)}</span>
            </td>
            <td class="cell-nowrap">
              <span class="status-tag ${isPrak ? "praktikum" : "teori"}">${esc(a.tipe_pertemuan)}</span>
              <span class="cell-sub">${esc(a.sks)} SKS</span>
            </td>
            <td class="cell-nowrap">
              <strong>${esc(a.nama_kelas)}</strong>
              <span class="cell-sub">Sem ${esc(a.semester)}</span>
            </td>
            <td>${esc(a.dosen_pengampu)}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("tr[data-task-id]").forEach((row) => {
      row.addEventListener("click", () => {
        const tid = Number(row.dataset.taskId);
        const found = state.assignments.find((x) => x.task_id === tid);
        if (found) openSessionModal(found);
      });
    });

    renderPaginationBar("schedulePaginationBar", pState, items.length, [25, 50, 100, 0], renderSchedule);
  }

  // ---------------- Detail Modal ----------------
  function openSessionModal(a) {
    get("modalCourseTitle").textContent = `${a.nama_mk} (${a.kode_mk})`;
    get("modalDetailBody").innerHTML = `
      <div class="detail-kv"><span>ID Penugasan</span><strong>${esc(a.penugasan_id)}</strong></div>
      <div class="detail-kv"><span>Kelas / Semester</span><strong>Kelas ${esc(a.nama_kelas)} (Semester ${esc(a.semester)})</strong></div>
      <div class="detail-kv"><span>Tipe &amp; Bobot SKS</span><strong>${esc(a.tipe_pertemuan)} (${esc(a.sks)} SKS / ${esc(a.durasi_menit)} menit)</strong></div>
      <div class="detail-kv"><span>Hari &amp; Waktu</span><strong>${esc(a.hari)}, ${esc(a.jam_mulai)} - ${esc(a.jam_selesai)} WIB</strong></div>
      <div class="detail-kv"><span>Ruangan &amp; Gedung</span><strong>${esc(a.kode_ruangan)} (${esc(a.gedung)}, Kapasitas ${esc(a.kapasitas_ruangan)} mhs)</strong></div>
      <div class="detail-kv"><span>Dosen Pengampu</span><strong>${esc(a.dosen_pengampu)}</strong></div>
    `;

    get("sessionModal").classList.add("open");
  }

  function closeSessionModal() {
    get("sessionModal").classList.remove("open");
  }

  // ---------------- Official Print View ----------------
  function renderOfficialPrintView(items = state.assignments) {
    const tbody = get("officialPrintTableBody");
    if (!tbody) return;
    const rows = items.slice();
    const dayRank = { Senin: 1, Selasa: 2, Rabu: 3, Kamis: 4, Jumat: 5, Sabtu: 6 };
    rows.sort((a, b) => {
      const da = dayRank[a.hari] || 99;
      const db = dayRank[b.hari] || 99;
      if (da !== db) return da - db;
      const ta = String(a.jam_mulai || "").localeCompare(String(b.jam_mulai || ""));
      if (ta !== 0) return ta;
      return String(a.nama_kelas || "").localeCompare(String(b.nama_kelas || ""));
    });

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;">Tidak ada data jadwal.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map((a) => {
        return `
          <tr>
            <td class="col-hari">${esc(a.hari)}</td>
            <td class="col-jam">${esc(a.jam_mulai.slice(0, 5))} - ${esc(a.jam_selesai.slice(0, 5))}</td>
            <td class="col-jenis">${esc(a.tipe_pertemuan)} - ${esc(a.sks ?? '—')} SKS</td>
            <td class="col-mk">${esc(a.kode_mk)} - ${esc(a.nama_mk)}</td>
            <td class="col-kelas">${esc(a.nama_kelas)}</td>
            <td class="col-ruangan">${esc(a.kode_ruangan)}${a.gedung !== '-' ? ` - ${esc(a.gedung)}` : ''}</td>
            <td class="col-dosen">${esc(a.dosen_pengampu)}</td>
          </tr>
        `;
      })
      .join("");
  }

  // ---------------- Wizard Stepper (Tab 2: Buat Jadwal) ----------------
  function setWizardStep(stepNum) {
    const target = Number(stepNum);
    if (target < 1 || target > 6) return;
    if (target > state.wizard.maxUnlockedStep) {
      showToast(`Selesaikan Step ${state.wizard.maxUnlockedStep} terlebih dahulu sebelum melanjutkan.`, "error");
      return;
    }
    state.wizard.currentStep = target;
    updateWizardStepperUI();
  }

  function completeAndAdvanceStep(fromStep) {
    const master = (state.overview && state.overview.master) || {};
    if (fromStep === 1 && (!master.courses || master.courses.length === 0)) {
      showToast("Tambahkan minimal 1 Mata Kuliah sebelum melanjutkan ke Step 2.", "error");
      return;
    }
    if (fromStep === 2 && (!master.rooms || master.rooms.length === 0)) {
      showToast("Tambahkan minimal 1 Ruangan & Lab sebelum melanjutkan ke Step 3.", "error");
      return;
    }
    if (fromStep === 3 && (!master.assignments_input?.length || master.assignments_input.some((a) => assignmentIssue(a, master)))) {
      showToast("Tambahkan atau impor penugasan yang cocok sebelum melanjutkan.", "error");
      return;
    }

    state.wizard.completedSteps.add(fromStep);
    const nextStep = Math.min(6, fromStep + 1);
    if (nextStep > state.wizard.maxUnlockedStep) {
      state.wizard.maxUnlockedStep = nextStep;
    }
    state.wizard.currentStep = nextStep;
    updateWizardStepperUI();
    const workspace = getActiveWorkspace();
    workspace.completedSteps = [...state.wizard.completedSteps];
    saveWorkspacesToStorage();
    renderDashboard();
  }

  function updateWizardStepperUI() {
    get('wizardBack').disabled = state.wizard.currentStep === 1;
    get('wizardNext').disabled = state.wizard.currentStep === 6;
    for (let i = 1; i <= 6; i++) {
      const btn = get(`wizStepBtn${i}`);
      const panel = get(`wizardStepPanel${i}`);
      const isCompleted = state.wizard.completedSteps.has(i);
      const isActive = state.wizard.currentStep === i;
      const isUnlocked = i <= state.wizard.maxUnlockedStep;

      if (btn) {
        btn.classList.toggle("active", isActive);
        btn.classList.toggle("completed", isCompleted && !isActive);
        btn.classList.toggle("unlocked", isUnlocked);
        btn.classList.toggle("locked", !isUnlocked);
        btn.disabled = !isUnlocked;
        btn.setAttribute("aria-disabled", isUnlocked ? "false" : "true");
        if (isActive) btn.setAttribute("aria-current", "step");
        else btn.removeAttribute("aria-current");
      }
      if (panel) {
        panel.classList.toggle("active", isActive);
      }
    }
  }

  function syncStep6PeriodPreview() {
    const sem = getActiveWorkspace()?.type || "-";
    const yr = getActiveWorkspace()?.tahun_akademik || "-";
    get("genHistoryLabel").placeholder = `Jadwal ${sem} ${yr}`;
  }

  function syncWizardForm(step) {
    const submit = get(`s${step}SubmitBtn`);
    const form = submit.form;
    const fields = [...form.querySelectorAll('input:not([type="hidden"]):not([readonly]), select')];
    const editing = Boolean(form.querySelector('input[type="hidden"]').value);
    const started = fields.some((field) => {
      const initial = field.id === 's1Semester' ? (state.workingSemesterType === 'Genap' ? '2' : '1') : field.defaultValue ?? '';
      return field.type === 'radio' ? field.checked !== field.defaultChecked : field.validity.badInput || field.value !== initial;
    });
    const missing = fields.some((field) => field.required && (field.type === 'radio' ? field.validity.valueMissing : !field.value.trim() && !field.validity.badInput));
    let issue = missing ? 'Lengkapi kolom wajib.' : fields.find((field) => !field.validity.valid)?.validationMessage;

    if (!issue && step === 1) {
      const total = Number(get('s1TotalSks').value);
      if (total < 1 || total > 8) issue = 'Total SKS harus antara 1 dan 8.';
    }
    if (!issue && (step === 4 || step === 5) && get(`s${step}Mulai`).valueAsNumber >= get(`s${step}Selesai`).valueAsNumber) {
      issue = 'Jam selesai harus setelah jam mulai.';
    }

    const card = form.closest('.wizard-input-card');
    card.dataset.formState = editing ? 'editing' : issue ? (started ? 'incomplete' : 'idle') : 'ready';
    const message = editing ? `Mode edit. ${issue || 'Perubahan siap disimpan.'}` : issue || 'Data siap ditambahkan.';
    const status = get(`s${step}FormStatus`);
    if (status.textContent !== message) status.textContent = message;
    submit.disabled = Boolean(issue);
    return !issue;
  }

  function setWizardFormMode(step, addLabel) {
    const submit = get(`s${step}SubmitBtn`);
    submit.textContent = addLabel || 'Simpan Perubahan';
    get(`s${step}CancelEditBtn`).hidden = Boolean(addLabel);
    get(`s${step}ClearBtn`).hidden = !addLabel;
    if (step === 3) get('btnOpenAddDosenModal').hidden = !addLabel;
    submit.form.parentElement.scrollTop = 0;
    syncWizardForm(step);
  }

  function updateWizardStatus() {
    const master = state.overview?.master;
    const ready = state.loadStatus === "ready" && Boolean(master);
    get("wizardBodyWrap").style.display = ready ? "grid" : "none";
    get('wizardNavigation').hidden = !ready;
    const status = get("wizDatasetStatus");
    get("wizardLoadNotice").hidden = ready;
    status.textContent = state.loadStatus === "error" ? "Gagal memuat data penyusunan." : "Memuat data penyusunan…";
    get("btnRetryWorkspaceData").hidden = state.loadStatus !== "error";
  }

  function resetWizard() {
    state.wizard.selections.clear();
    state.wizard.currentStep = 1;
    state.wizard.completedSteps = new Set(getActiveWorkspace()?.completedSteps || []);
    state.wizard.maxUnlockedStep = Math.min(6, Math.max(0, ...state.wizard.completedSteps) + 1);
    [resetStep1Form, resetStep2Form, resetStep3Form, resetStep4Form, resetStep5Form].forEach((reset) => reset());
    ["s1CourseSearch", "s2RoomSearch", "s3SemesterFilter", "s3SearchInput", "genHistoryLabel"].forEach((id) => {
      get(id).value = "";
    });
    get("solverTimeoutSelect").value = "60";
    root.querySelectorAll("#s1Semester option").forEach((option) => {
      option.disabled = Number(option.value) % 2 !== (state.workingSemesterType === "Genap" ? 0 : 1);
      option.hidden = option.disabled;
    });
    get("s1Semester").value = state.workingSemesterType === "Genap" ? "2" : "1";
    syncWizardForm(1);
    setSolverClock();
    get('solverLog').textContent = 'Belum ada log. Jalankan optimasi untuk memulai.';
    get("genSuccessBox").style.display = "none";
    updateWizardStepperUI();
    syncStep6PeriodPreview();
  }

  function renderWizardAllSteps() {
    const ov = state.overview;
    if (!ov || !ov.master) return;
    const m = ov.master;

    get("wizStepCount1").textContent = `${(m.courses || []).length} MK`;
    get("wizStepCount2").textContent = `${(m.rooms || []).length} Ruang`;
    get("wizStepCount3").textContent = `${(m.assignments_input || []).length} Rombel`;
    get("wizStepCount4").textContent = `${(m.room_blocks || []).length} Blokir`;
    get("wizStepCount5").textContent = `${(m.lecturer_unavailability || []).length} Aturan`;

    get("s1BadgeCount").textContent = `${(m.courses || []).length} Mata Kuliah`;
    get("s2BadgeCount").textContent = `${(m.rooms || []).length} Ruangan`;
    get("s3BadgeCount").textContent = `${(m.assignments_input || []).length} Penugasan`;
    get("s4BadgeCount").textContent = `${(m.room_blocks || []).length} Aturan`;
    get("s5BadgeCount").textContent = `${(m.lecturer_unavailability || []).length} Aturan`;

    renderStep1CourseTable();
    renderStep2RoomTable();
    populateStep3Selects();
    renderStep3AssignmentTable();
    populateStep4And5Selects();
    renderStep4RoomBlockTable();
    renderStep5DosenBlockTable();
    renderStep6Summary();
    for (let step = 1; step <= 5; step++) syncSelection(step);
    for (let step = 1; step <= 5; step++) syncWizardForm(step);
    updateWizardStepperUI();
  }

  function wizardRowActions(step, attribute, id, label) {
    const selection = state.wizard.selections.get(step);
    if (selection) return `<input class="wizard-row-choice" type="checkbox" value="${esc(id)}" aria-label="Pilih ${esc(label)}" ${selection.has(String(id)) ? 'checked' : ''}>`;
    const actions = [
      ['edit', 'Edit', 'm14 6 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z'],
      ['del', 'Hapus', 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5'],
    ];
    return `<div class="action-btn-group">${actions.map(([action, name, path]) => `
      <button type="button" class="btn-table-action wizard-icon-button btn-s${step}-${action}${action === 'del' ? ' danger' : ''}"
        data-${attribute}="${esc(id)}" aria-label="${name} ${esc(label)}" title="${name}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>
      </button>`).join('')}</div>`;
  }

  function emptyRow(columns, message) {
    return `<tr class="table-empty"><td colspan="${columns}"><div class="wizard-empty-message"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 13l3-7h10l3 7v5H4zm0 0h5l1 2h4l1-2h5"/></svg><span>${esc(message)}</span></div></td></tr>`;
  }

  function wizardList(step) {
    return get(`wizardStepPanel${step}`).firstElementChild;
  }

  function syncSelection(step) {
    const card = wizardList(step);
    const items = [...card.querySelectorAll('.wizard-row-choice')];
    const toolbar = card.querySelector('.wizard-selection');
    const selection = state.wizard.selections.get(step);
    card.querySelector('[data-list-title]').hidden = Boolean(selection);
    toolbar.hidden = !selection;
    card.querySelector('thead th:last-child').textContent = selection ? 'Pilih' : 'Aksi';
    if (!selection) return;
    selection.clear();
    for (const item of items) if (item.checked) selection.add(item.value);
    toolbar.querySelector('[data-select-action="all"]').disabled = !items.some((item) => !item.checked);
    const remove = toolbar.querySelector('[data-select-action="delete"]');
    remove.disabled = !selection.size;
    remove.textContent = `Hapus Terpilih${selection.size ? ` (${selection.size})` : ''}`;
  }

  function requestDeleteRows(step, ids) {
    const master = state.overview?.master;
    if (!master || !ids.length) return;
    const selected = new Set(ids);
    const kind = ['courses', 'rooms', 'assignments_input', 'room_blocks', 'lecturer_unavailability'][step - 1];
    const key = (row) => step === 1 ? row.kode_mk : step === 2 ? row.kode_ruangan : step === 3 ? assignmentKey(row) : String(row.id);
    const removed = master[kind].filter((row) => selected.has(key(row)));
    if (!removed.length) return;
    const count = removed.length;
    confirmDelete('Hapus Data?', `Hapus ${count} data dari workspace ini? Tindakan ini tidak dapat dibatalkan.`, () => {
      const current = state.overview.master;
      if (step === 1 && current.assignments_input.some((a) => removed.some((row) => row.id === a.course_id))) {
        throw new Error('Hapus penugasan yang menggunakan mata kuliah terpilih terlebih dahulu.');
      }
      const rooms = current.rooms.filter((row) => !selected.has(row.kode_ruangan));
      if (step === 2 && (current.assignments_input.some((a) => !assignmentIssue(a, current) && assignmentIssue(a, { ...current, rooms })) ||
          current.room_blocks.some((row) => removed.some((room) => room.id === row.room_id)))) {
        throw new Error('Ruangan terpilih masih diperlukan oleh penugasan atau aturan blokir.');
      }
      const editing = get(`s${step}SubmitBtn`).form.querySelector('input[type="hidden"]').value;
      if (!updateInputSnapshot((snap) => { snap[kind] = snap[kind].filter((row) => !selected.has(key(row))); })) {
        throw new Error('Data belum dapat dihapus. Coba lagi setelah perubahan lain selesai.');
      }
      if (selected.has(editing)) wizardForms[step - 1].reset();
      const card = wizardList(step);
      const focus = state.wizard.selections.has(step) ? '[data-select-action="cancel"]' : '[data-select-action="start"]';
      requestAnimationFrame(() => card.querySelector(focus).focus());
      showToast(`${count} data dihapus dari workspace.`, 'success');
    });
  }

  // --- Step 1: Master Kurikulum MK ---
  function renderStep1CourseTable() {
    const ov = state.overview;
    if (!ov || !ov.master) return;
    const search = (get("s1CourseSearch").value || "").trim().toLowerCase();
    const rows = ov.master.courses.filter(
      (c) => !search || `${c.kode_mk} ${c.nama_mk} ${c.nama_inggris || ""} ${c.rumpun_peminatan || ""} ${c.kategori_kurikulum || ""}`.toLowerCase().includes(search)
    );
    const tbody = get("s1CourseTableBody");
    if (rows.length === 0) {
      tbody.innerHTML = emptyRow(7, search ? 'Tidak ada mata kuliah yang cocok.' : 'Belum ada input manual. Gunakan form atau buka Impor Mata Kuliah.');
      return;
    }
    tbody.innerHTML = rows
      .map(
        (c) => `
        <tr>
          <td><strong>${esc(c.kode_mk)}</strong></td>
          <td>
            <strong>${esc(c.nama_mk)}</strong>
            ${c.nama_inggris ? `<br /><span style="font-size:11.5px; color:var(--text-muted);">${esc(c.nama_inggris)}</span>` : ""}
          </td>
          <td>${esc(c.sks_teori)} / ${esc(c.sks_praktikum)} / <strong>${esc(c.total_sks)}</strong></td>
          <td>
            <span class="badge ${c.tipe === "pilihan" ? "badge-gold" : "badge-teori"}">${esc(c.tipe === "pilihan" ? "Pilihan" : "Wajib")}</span>
            ${c.kategori_kurikulum && c.kategori_kurikulum !== "-" ? `<div style="font-size:11.5px; color:var(--text-secondary); margin-top:2px;">${esc(c.kategori_kurikulum)}</div>` : ""}
          </td>
          <td>${esc(c.rumpun_peminatan || "-")}</td>
          <td>${esc(c.prasyarat || "-")}</td>
          <td>${wizardRowActions(1, 'kode', c.kode_mk, `mata kuliah ${c.kode_mk}`)}</td>
        </tr>`
      )
      .join("");

    tbody.querySelectorAll(".btn-s1-edit").forEach((b) => {
      b.addEventListener("click", () => {
        const c = (state.overview.master.courses || []).find((x) => x.kode_mk === b.dataset.kode);
        if (!c) return;
        get("s1EditingKode").value = c.kode_mk;
        get("s1KodeMk").value = c.kode_mk;
        get("s1NamaMk").value = c.nama_mk;
        get("s1NamaInggris").value = c.nama_inggris || "";
        get("s1SksTeori").value = c.sks_teori;
        get("s1SksPrak").value = c.sks_praktikum;
        get("s1TotalSks").value = Number(c.sks_teori) + Number(c.sks_praktikum);
        setRadio('s1TipeMk', c.tipe === 'pilihan' ? 'Pilihan' : 'Wajib');
        const s1SemEl = get("s1Semester");
        if (s1SemEl) s1SemEl.value = String(c.semester || 1);
        get("s1KategoriKur").value = c.kategori_kurikulum && c.kategori_kurikulum !== "-" ? c.kategori_kurikulum : "";
        get("s1Rumpun").value = c.rumpun_peminatan && c.rumpun_peminatan !== "-" ? c.rumpun_peminatan : "";
        get("s1Prasyarat").value = c.prasyarat && c.prasyarat !== "-" ? c.prasyarat : "";
        setWizardFormMode(1);
        get("s1KodeMk").focus();
      });
    });

    tbody.querySelectorAll(".btn-s1-del").forEach((b) => {
      b.addEventListener("click", () => requestDeleteRows(1, [b.dataset.kode]));
    });
  }

  function resetStep1Form() {
    get("step1CourseForm").reset();
    get("s1Semester").value = state.workingSemesterType === "Genap" ? "2" : "1";
    get("s1EditingKode").value = "";
    get("s1KategoriKur").value = "";
    setWizardFormMode(1, "Tambah Mata Kuliah");
  }

  // --- Step 2: Master Ruangan & Lab ---
  function renderStep2RoomTable() {
    const ov = state.overview;
    if (!ov || !ov.master) return;
    const search = (get("s2RoomSearch").value || "").trim().toLowerCase();
    const rows = ov.master.rooms.filter(
      (r) => !search || `${r.kode_ruangan} ${r.gedung} ${r.kategori}`.toLowerCase().includes(search)
    );
    const tbody = get("s2RoomTableBody");
    if (rows.length === 0) {
      tbody.innerHTML = emptyRow(5, search ? 'Tidak ada ruangan yang cocok.' : 'Belum ada input manual. Gunakan form atau buka Impor Ruangan & Lab.');
      return;
    }
    tbody.innerHTML = rows
      .map(
        (r) => `
        <tr>
          <td><strong>${esc(r.kode_ruangan)}</strong></td>
          <td>${esc(r.gedung)}</td>
          <td><span class="badge ${r.is_lab ? "badge-praktikum" : "badge-teori"}">${esc(r.kategori)}</span></td>
          <td>${esc(r.kapasitas)} mhs</td>
          <td>${wizardRowActions(2, 'kode', r.kode_ruangan, `ruangan ${r.kode_ruangan}`)}</td>
        </tr>`
      )
      .join("");

    tbody.querySelectorAll(".btn-s2-edit").forEach((b) => {
      b.addEventListener("click", () => {
        const r = (state.overview.master.rooms || []).find((x) => x.kode_ruangan === b.dataset.kode);
        if (!r) return;
        get("s2EditingKode").value = r.kode_ruangan;
        get("s2KodeRuangan").value = r.kode_ruangan;
        get("s2Gedung").value = r.gedung;
        setRadio('s2Kategori', roomIsLab(r) ? 'Kelas Praktikum' : 'Kelas Teori');
        get("s2Kapasitas").value = r.kapasitas;
        setWizardFormMode(2);
        get("s2KodeRuangan").focus();
      });
    });

    tbody.querySelectorAll(".btn-s2-del").forEach((b) => {
      b.addEventListener("click", () => requestDeleteRows(2, [b.dataset.kode]));
    });
  }

  function resetStep2Form() {
    get("step2RoomForm").reset();
    get("s2EditingKode").value = "";
    setWizardFormMode(2, "Tambah Ruangan");
  }

  // --- Step 3: Penugasan Mengajar ---
  function populateStep3Selects() {
    const m = (state.overview && state.overview.master) || {};
    const courses = m.courses || [];
    const lecturers = m.lecturers || [];
    const allowedSems = state.workingSemesterType === "Genap" ? [2, 4, 6, 8] : [1, 3, 5, 7];

    const semSel = get("s3Semester");
    const prevSem = semSel.value;
    semSel.innerHTML =
      `<option value="" hidden></option>` +
      allowedSems.map((s) => `<option value="${s}">${s}</option>`).join("");
    semSel.value = allowedSems.map(String).includes(prevSem) ? prevSem : "";

    const semFilterSel = get("s3SemesterFilter");
    const prevSemFilter = semFilterSel.value;
    semFilterSel.innerHTML =
      `<option value="">Semua semester</option>` +
      allowedSems.map((s) => `<option value="${s}">Semester ${s}</option>`).join("");
    semFilterSel.value = allowedSems.map(String).includes(prevSemFilter) ? prevSemFilter : "";

    const mkSel = get("s3KodeMk");
    const prevMk = mkSel.value;
    mkSel.innerHTML =
      `<option value="" hidden></option>` +
      courses.map((c) => `<option value="${esc(c.kode_mk)}">${esc(c.nama_mk)} (${esc(c.kode_mk)})</option>`).join("");
    mkSel.value = prevMk && courses.some((c) => c.kode_mk === prevMk) ? prevMk : "";

    const dosenSel = get("s3Dosen");
    const prevDosen = dosenSel.value;
    dosenSel.innerHTML =
      `<option value="" hidden></option>` +
      lecturers.map((d) => `<option value="${d.id}">${esc(d.nama_dosen)}</option>`).join("");
    dosenSel.value = prevDosen;
    populateAssignmentClasses();
  }

  function populateAssignmentClasses() {
    const semester = Number(get("s3Semester").value);
    const select = get("s3Kelas");
    const previous = select.value;
    const classes = (state.overview?.master?.classes || []).filter((cls) => cls.semester === semester);
    select.innerHTML = `<option value=""></option>` + classes.map((cls) => `<option value="${cls.id}">${esc(cls.nama_kelas)}</option>`).join("");
    select.value = classes.some((cls) => String(cls.id) === previous) ? previous : "";
  }

  function renderStep3AssignmentTable() {
    const m = (state.overview && state.overview.master) || {};
    const semFilter = get("s3SemesterFilter").value;
    const search = (get("s3SearchInput").value || "").trim().toLowerCase();

    const rows = (m.assignments_input || []).filter((a) => {
      if (semFilter && String(a.semester) !== String(semFilter)) return false;
      if (search && !`${a.kode_mk} ${a.nama_mk} ${a.kelas} ${a.dosen_pengampu}`.toLowerCase().includes(search)) {
        return false;
      }
      return true;
    });

    const tbody = get("s3AssignmentTableBody");
    if (rows.length === 0) {
      tbody.innerHTML = emptyRow(7, search || semFilter ? 'Tidak ada penugasan yang cocok.' : 'Belum ada input manual. Gunakan form atau buka Impor Penugasan.');
      return;
    }

    tbody.innerHTML = rows
      .map(
        (a, idx) => `
        <tr role="row">
          <td role="cell">${idx + 1}</td>
          <td role="cell"><strong>${esc(a.kode_mk)}</strong></td>
          <td role="cell">${esc(a.nama_mk)}</td>
          <td role="cell">${esc(a.semester)}</td>
          <td role="cell"><strong>${esc(a.kelas)}</strong></td>
          <td role="cell">${esc(a.dosen_pengampu)}</td>
          <td role="cell">${wizardRowActions(3, 'id', a.id, `penugasan ${a.kode_mk} ${a.kelas}`)}</td>
        </tr>`
      )
      .join("");

    tbody.querySelectorAll(".btn-s3-edit").forEach((b) => {
      b.addEventListener("click", () => {
        const a = (state.overview.master.assignments_input || []).find((x) => x.id === b.dataset.id);
        if (!a) return;
        get("s3EditingId").value = a.id;
        get("s3KodeMk").value = a.kode_mk;
        get("s3Semester").value = String(a.semester);
        populateAssignmentClasses();
        get("s3Kelas").value = String(a.class_id);
        get("s3Dosen").value = String(a.lecturer_id);
        setWizardFormMode(3);
        get("s3KodeMk").focus();
      });
    });

    tbody.querySelectorAll(".btn-s3-del").forEach((b) => {
      b.addEventListener("click", () => requestDeleteRows(3, [b.dataset.id]));
    });
  }

  function resetStep3Form() {
    get("step3AssignmentForm").reset();
    get("s3EditingId").value = "";
    get("s3KodeMk").value = "";
    get("s3Semester").value = "";
    populateAssignmentClasses();
    get("s3Dosen").value = "";
    setWizardFormMode(3, "Tambah Penugasan");
  }

  // --- Step 4 & Step 5 Selects (Blank default per user preference) ---
  function populateStep4And5Selects() {
    const m = (state.overview && state.overview.master) || {};
    const rooms = m.rooms || [];
    const lecturerIds = new Set(m.assignments_input?.map((row) => row.lecturer_id));
    const lecturers = (m.lecturers || []).filter((row) => lecturerIds.has(row.id));

    const rSel = get("s4KodeRuangan");
    const prevR = rSel.value;
    rSel.innerHTML =
      `<option value="" hidden></option>` +
      rooms.map((r) => `<option value="${esc(r.kode_ruangan)}">${esc(r.kode_ruangan)} (${esc(r.gedung)})</option>`).join("");
    rSel.value = prevR && rooms.some((r) => r.kode_ruangan === prevR) ? prevR : "";

    const dSel = get("s5NamaDosen");
    const prevD = dSel.value;
    dSel.innerHTML =
      `<option value="" hidden></option>` +
      lecturers.map((d) => `<option value="${esc(d.id)}">${esc(d.nama_dosen)}</option>`).join("");
    dSel.value = lecturers.some((d) => String(d.id) === prevD) ? prevD : '';
  }

  function renderStep4RoomBlockTable() {
    const m = (state.overview && state.overview.master) || {};
    const blocks = m.room_blocks || [];
    const tbody = get("s4RoomBlockTableBody");
    if (blocks.length === 0) {
      tbody.innerHTML = emptyRow(6, 'Belum ada aturan blokir ruangan.');
      return;
    }
    tbody.innerHTML = blocks
      .map(
        (b) => `
        <tr>
          <td><strong>${esc(b.kode_ruangan)}</strong></td>
          <td>${esc(b.hari)}</td>
          <td>${esc(b.jam_mulai)}</td>
          <td>${esc(b.jam_selesai)}</td>
          <td>${esc(b.keterangan)}</td>
          <td>${wizardRowActions(4, 'id', b.id, `blokir ${b.kode_ruangan}, ${b.hari} ${b.jam_mulai}`)}</td>
        </tr>`
      )
      .join("");

    tbody.querySelectorAll(".btn-s4-edit").forEach((btn) => {
      listen(btn, "click", () => {
        const b = (state.overview.master.room_blocks || []).find((x) => String(x.id) === String(btn.dataset.id));
        if (!b) return;
        get("s4EditingId").value = b.id;
        get("s4KodeRuangan").value = b.kode_ruangan;
        get("s4Hari").value = b.hari;
        get("s4Mulai").value = b.jam_mulai;
        get("s4Selesai").value = b.jam_selesai;
        get("s4Ket").value = b.keterangan;
        setWizardFormMode(4);
        get("s4KodeRuangan").focus();
      });
    });

    tbody.querySelectorAll(".btn-s4-del").forEach((btn) => {
      btn.addEventListener("click", () => requestDeleteRows(4, [btn.dataset.id]));
    });
  }

  function resetStep4Form() {
    get("step4RoomBlockForm").reset();
    get("s4EditingId").value = "";
    get("s4KodeRuangan").value = "";
    get("s4Hari").value = "";
    get("s4Mulai").value = "";
    get("s4Selesai").value = "";
    get("s4Ket").value = "";
    setWizardFormMode(4, "Tambah Blokir Ruangan");
  }

  function renderStep5DosenBlockTable() {
    const m = (state.overview && state.overview.master) || {};
    const rules = m.lecturer_unavailability || [];
    const tbody = get("s5DosenBlockTableBody");
    if (rules.length === 0) {
      tbody.innerHTML = emptyRow(6, 'Belum ada aturan dosen berhalangan.');
      return;
    }
    tbody.innerHTML = rules
      .map(
        (r) => `
        <tr>
          <td><strong>${esc(r.nama_dosen)}</strong></td>
          <td>${esc(r.hari)}</td>
          <td>${esc(r.jam_mulai)}</td>
          <td>${esc(r.jam_selesai)}</td>
          <td>${esc(r.keterangan)}</td>
          <td>${wizardRowActions(5, 'id', r.id, `aturan ${r.nama_dosen}, ${r.hari} ${r.jam_mulai}`)}</td>
        </tr>`
      )
      .join("");

    tbody.querySelectorAll(".btn-s5-edit").forEach((btn) => {
      listen(btn, "click", () => {
        const r = (state.overview.master.lecturer_unavailability || []).find((x) => String(x.id) === String(btn.dataset.id));
        if (!r) return;
        get("s5EditingId").value = r.id;
        get("s5NamaDosen").value = String(r.lecturer_id);
        get("s5Hari").value = r.hari;
        get("s5Mulai").value = r.jam_mulai;
        get("s5Selesai").value = r.jam_selesai;
        get("s5Ket").value = r.keterangan || "";
        setWizardFormMode(5);
        get("s5NamaDosen").focus();
      });
    });

    tbody.querySelectorAll(".btn-s5-del").forEach((btn) => {
      btn.addEventListener("click", () => requestDeleteRows(5, [btn.dataset.id]));
    });
  }

  function resetStep5Form() {
    get("step5DosenBlockForm").reset();
    get("s5EditingId").value = "";
    get("s5NamaDosen").value = "";
    get("s5Hari").value = "";
    get("s5Mulai").value = "";
    get("s5Selesai").value = "";
    get("s5Ket").value = "";
    setWizardFormMode(5, "Tambah Dosen Berhalangan");
  }

  function renderStep6Summary() {
    const m = (state.overview && state.overview.master) || {};
    const grid = get("genSummaryGrid");
    if (!grid) return;
    const issue = !m.assignments_input?.length ? "Tambahkan atau impor penugasan terlebih dahulu."
      : m.assignments_input.map((a) => assignmentIssue(a, m)).find(Boolean);
    get("optimizeReadiness").textContent = issue || "Optimasi menggunakan input manual dan hasil impor workspace ini.";
    get("btnRunOptimize").disabled = Boolean(issue || state.pendingWrites || !get('solverTimeoutSelect').validity.valid);
    get('solverChangeLimit').disabled = Boolean(state.pendingWrites);
    const stats = [
      { label: "Mata Kuliah", val: (m.courses || []).length },
      { label: "Ruangan", val: (m.rooms || []).length },
      { label: "Penugasan", val: (m.assignments_input || []).length },
      { label: "Blokir Ruangan", val: (m.room_blocks || []).length },
      { label: "Dosen Berhalangan", val: (m.lecturer_unavailability || []).length },
    ];
    grid.innerHTML = stats
      .map((s) => `<div class="gen-summary-item"><span>${esc(s.label)}</span><strong>${s.val}</strong></div>`)
      .join("");
  }

  // ---------------- Rooms Directory + CRUD (Tab 3) ----------------
  function openCrudModal(title, fieldsHtml, onSubmit) {
    state.crudModalContext = { onSubmit };
    get("crudModalTitle").textContent = title;
    get("crudModalFields").innerHTML = fieldsHtml;
    get('crudError').textContent = '';
    get("crudModal").showModal();
    const firstInput = root.querySelector("#crudModalFields input, #crudModalFields select");
    if (firstInput) firstInput.focus();
  }

  function closeCrudModal() {
    state.crudModalContext = null;
    if (get('crudModal').open) get('crudModal').close();
  }

  function openLecturerCrudModal(lec = null) {
    const isEdit = Boolean(lec);
    openCrudModal(
      isEdit ? `Edit Data Dosen (${lec.dosen_id})` : "Tambah Dosen Baru",
      `
        <div class="form-group" style="margin-bottom:10px;">
          <label for="mDosenId">ID Dosen (Opsional jika baru)</label>
          <input type="text" id="mDosenId" class="input-control" value="${esc(lec ? lec.dosen_id : "")}" ${isEdit ? "required" : ""} />
        </div>
        <div class="form-group">
          <label for="mDosenNama">Nama Lengkap Dosen</label>
          <input type="text" id="mDosenNama" class="input-control" value="${esc(lec ? lec.nama_dosen : "")}" required />
        </div>
      `,
      async () => {
        const payload = {
          dosen_id: get("mDosenId").value.trim() || `DSN-${Date.now()}`,
          nama_dosen: get("mDosenNama").value.trim(),
        };
        if (isEdit) {
          showToast("Edit data dosen belum didukung oleh API backend.", "warning");
          return;
        } else {
          const created = await apiFetch(workspaceCatalogUrl("/lecturers/"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          mutateActiveWorkspaceSnapshot((snap) => {
            snap.lecturers = [...(snap.lecturers || []), created];
          });
          showToast(`Dosen "${payload.nama_dosen}" ditambahkan.`, "success");
        }
        closeCrudModal();
        await loadPortalData();
      }
    );
  }

  function setupClearableInput(inputId, btnId, onClear) {
    const input = get(inputId);
    const btn = get(btnId);
    if (!input || !btn) return;
    const toggle = () => btn.classList.toggle("visible", input.value.trim().length > 0);
    listen(input, "input", toggle);
    listen(btn, "click", () => {
      input.value = "";
      toggle();
      input.focus();
      if (onClear) onClear();
    });
    toggle();
  }

  function syncClearButtons() {
    const query = get("filterQuery");
    get("clearFilterQuery").classList.toggle("visible", query.value.trim().length > 0);
  }


  const savedMode = readStorage(STORAGE_KEYS.viewMode, "calendar");
  state.viewMode = savedMode === "table" ? "table" : "calendar";
  syncViewMode();

  loadWorkspacesFromStorage();
  listen(get("btnRetryWorkspaceData"), "click", loadPortalData);
  root.querySelectorAll("[data-import-kind]").forEach((btn) => listen(btn, "click", () => openImportModal(btn.dataset.importKind, btn)));
  listen(get("importClose"), "click", () => get("workspaceImportDialog").close());

  // Schedule View & Filters
  listen(get("viewModeCalendarBtn"), "click", () => setViewMode("calendar"));
  listen(get("viewModeTableBtn"), "click", () => setViewMode("table"));
  ["filterSemester", "filterKelas", "filterDosen", "filterRuangan", "filterTipe"].forEach((id) => {
    listen(get(id), "change", () => {
      state.pagination.schedule.page = 1;
      renderSchedule();
    });
  });
  listen(get("filterQuery"), "input", () => {
    state.pagination.schedule.page = 1;
    renderSchedule();
  });
  listen(get("btnResetFilters"), "click", () => {
    resetScheduleFilters();
    renderSchedule();
  });

  // Search Inputs Clearable
  setupClearableInput("filterQuery", "clearFilterQuery", () => {
    state.pagination.schedule.page = 1;
    renderSchedule();
  });
  // Modals Close & Keyboard Escape
  listen(get("btnCloseModal"), "click", closeSessionModal);
  listen(get("sessionModal"), "click", (e) => {
    if (e.target.id === "sessionModal") closeSessionModal();
  });
  listen(get("btnCloseCrudModal"), "click", closeCrudModal);
  listen(get("btnCancelCrudModal"), "click", closeCrudModal);
  listen(get("crudModal"), "click", (e) => {
    if (e.target.id === "crudModal") closeCrudModal();
  });
  listen(get("crudModalForm"), "submit", async (e) => {
    e.preventDefault();
    const save = get('btnSaveCrudModal');
    if (!state.crudModalContext?.onSubmit || save.disabled) return;
    save.disabled = true;
    get('crudError').textContent = '';
    try {
      await state.crudModalContext.onSubmit();
    } catch (err) {
      get('crudError').textContent = err.message;
    } finally {
      save.disabled = false;
    }
  });
  listen(document, "keydown", (e) => {
    if (e.key === "Escape") {
      closeSessionModal();
      closeCrudModal();
    }
  });

  // Wizard Stepper Navigation Buttons
  root.querySelectorAll(".wizard-step").forEach((btn) => {
    listen(btn, "click", () => setWizardStep(Number(btn.dataset.step)));
  });
  listen(get('wizardBack'), 'click', () => setWizardStep(state.wizard.currentStep - 1));
  listen(get('wizardNext'), 'click', () => completeAndAdvanceStep(state.wizard.currentStep));

  // Step 1 Form: Kurikulum MK CRUD
  const s1T = get("s1SksTeori");
  const s1P = get("s1SksPrak");
  const s1Tot = get("s1TotalSks");
  const updateS1Total = () => {
    s1Tot.value = s1T.value !== '' && s1P.value !== '' ? Number(s1T.value) + Number(s1P.value) : '';
  };
  listen(s1T, "input", updateS1Total);
  listen(s1P, "input", updateS1Total);
  listen(get("s1CancelEditBtn"), "click", resetStep1Form);
  listen(get("step1CourseForm"), "submit", async (e) => {
    e.preventDefault();
    if (!syncWizardForm(1) || state.pendingWrites || state.loadStatus !== "ready") return;
    const editingKode = get("s1EditingKode").value;
    const existingCourse = editingKode
      ? (state.overview?.master?.all_courses || state.overview?.master?.courses || []).find(
          (x) => x.kode_mk === editingKode
        )
      : null;
    const sksTeori = Number(s1T.value || 0);
    const sksPrak = Number(s1P.value || 0);
    const tipeRaw = radioValue('s1TipeMk');
    const payload = {
      kode_mk: get("s1KodeMk").value.trim(),
      nama_mk: get("s1NamaMk").value.trim(),
      sks_teori: sksTeori,
      sks_praktikum: sksPrak,
      total_sks: sksTeori + sksPrak,
      semester: Number(get("s1Semester")?.value || (existingCourse ? existingCourse.semester : (state.workingSemesterType === "Genap" ? 2 : 1))),
      tipe: tipeRaw.toLowerCase() === "pilihan" ? "pilihan" : "wajib",
      tipe_ruangan: sksPrak > 0 ? "Kelas Praktikum" : "Kelas Teori",
    };
    const details = {
      nama_inggris: get("s1NamaInggris").value.trim(),
      kategori_kurikulum: get("s1KategoriKur").value,
      rumpun_peminatan: get("s1Rumpun").value,
      prasyarat: get("s1Prasyarat").value.trim(),
      origin: "manual",
    };
    if (existingCourse && payload.semester !== existingCourse.semester &&
        state.overview.master.assignments_input.some((row) => row.course_id === existingCourse.id)) {
      return showToast("Hapus penugasan mata kuliah ini sebelum mengubah semester.", "error");
    }
    try {
      if (editingKode && existingCourse) {
        const updated = await apiFetch(workspaceCatalogUrl(`/courses/${existingCourse.id}`), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        mutateActiveWorkspaceSnapshot((snap) => {
          snap.courses = (snap.courses || []).map((x) => (x.id === existingCourse.id ? { ...updated, ...details } : x));
        });
        showToast(`Mata kuliah ${payload.kode_mk} diperbarui.`, "success");
      } else {
        const created = await apiFetch(workspaceCatalogUrl("/courses/"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        mutateActiveWorkspaceSnapshot((snap) => {
          snap.courses = [...(snap.courses || []), { ...created, ...details }];
        });
        showToast(`Mata kuliah ${payload.kode_mk} ditambahkan.`, "success");
      }
      resetStep1Form();
      await loadPortalData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Step 2 Form: Ruangan & Lab CRUD
  listen(get("s2CancelEditBtn"), "click", resetStep2Form);
  listen(get("step2RoomForm"), "submit", async (e) => {
    e.preventDefault();
    if (!syncWizardForm(2) || state.pendingWrites || state.loadStatus !== "ready") return;
    const editingKode = get("s2EditingKode").value;
    const payload = {
      kode_ruangan: get("s2KodeRuangan").value.trim(),
      gedung: get("s2Gedung").value.trim(),
      kategori: radioValue('s2Kategori'),
      kapasitas: Number(get("s2Kapasitas")?.value || 40),
      is_shared: true,
    };
    const master = state.overview.master;
      const existing = master.rooms.find((row) => row.kode_ruangan === editingKode);
    const rooms = master.rooms.map((row) => row === existing ? payload : row);
    if (existing && master.assignments_input.some((row) => !assignmentIssue(row, master) && assignmentIssue(row, { ...master, rooms }))) {
      return showToast("Perubahan ini membuat penugasan tidak memiliki ruangan yang sesuai.", "error");
    }
    try {
      const saved = await apiFetch(workspaceCatalogUrl(existing ? `/rooms/${existing.id}` : "/rooms/"), {
        method: existing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      mutateActiveWorkspaceSnapshot((snap) => {
        snap.rooms = [...snap.rooms.filter((row) => row.id !== saved.id), { ...saved, origin: "manual" }];
        snap.room_blocks = (snap.room_blocks || []).map((row) => row.room_id === saved.id ? { ...row, kode_ruangan: saved.kode_ruangan } : row);
      });
      showToast(existing ? "Ruangan diperbarui." : "Ruangan ditambahkan.", "success");
      resetStep2Form();
      await loadPortalData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Step 3 Form: Penugasan Mengajar CRUD
  listen(get("btnOpenAddDosenModal"), "click", () => openLecturerCrudModal());
  listen(get("s3CancelEditBtn"), "click", resetStep3Form);
  listen(get("s3Semester"), "change", populateAssignmentClasses);
  listen(get("s3KodeMk"), "change", (e) => {
    const course = state.overview?.master.courses.find((row) => row.kode_mk === e.target.value);
    get("s3Semester").value = course?.semester || "";
    populateAssignmentClasses();
  });
  listen(get("step3AssignmentForm"), "submit", (e) => {
    e.preventDefault();
    if (!syncWizardForm(3)) return;
    const master = state.overview?.master;
    if (!master) return;
    const code = get("s3KodeMk").value;
    const editingId = get("s3EditingId").value;
    const row = {
      course_id: master.courses.find((c) => c.kode_mk === code)?.id,
      class_id: Number(get("s3Kelas").value),
      lecturer_id: Number(get("s3Dosen").value),
      origin: "manual",
    };
    const issue = assignmentIssue(row, master);
    if (issue) return showToast(issue, "error");
    if (master.assignments_input.some((a) => a.id !== editingId && a.id === assignmentKey(row))) {
      return showToast("Mata kuliah dan kelas ini sudah memiliki penugasan.", "error");
    }
    if (updateInputSnapshot((snap) => {
      snap.assignments_input = [...(snap.assignments_input || []).filter((a) => assignmentKey(a) !== editingId), row];
    })) resetStep3Form();
  });

  listen(get("s4CancelEditBtn"), "click", resetStep4Form);
  listen(get("s5CancelEditBtn"), "click", resetStep5Form);
  listen(get("step4RoomBlockForm"), "submit", (event) => {
    event.preventDefault();
    if (!syncWizardForm(4)) return;
    const room = state.overview?.master?.rooms.find((row) => row.kode_ruangan === get("s4KodeRuangan").value);
    if (!room) return;
    saveWorkspaceRule("room_blocks", "s4", { room_id: room.id, kode_ruangan: room.kode_ruangan }, resetStep4Form);
  });
  listen(get("step5DosenBlockForm"), "submit", (event) => {
    event.preventDefault();
    if (!syncWizardForm(5)) return;
    const lecturer = state.overview?.master?.lecturers.find((row) => String(row.id) === get('s5NamaDosen').value);
    if (!lecturer) return;
    saveWorkspaceRule("lecturer_unavailability", "s5", { lecturer_id: lecturer.id, nama_dosen: lecturer.nama_dosen, tipe: "unavailable" }, resetStep5Form);
  });

  const wizardForms = [
    { reset: resetStep1Form, render: renderStep1CourseTable, filters: [['s1CourseSearch', 'input']] },
    { reset: resetStep2Form, render: renderStep2RoomTable, filters: [['s2RoomSearch', 'input']] },
    { reset: resetStep3Form, render: renderStep3AssignmentTable, filters: [['s3SearchInput', 'input'], ['s3SemesterFilter', 'change']] },
    { reset: resetStep4Form, render: renderStep4RoomBlockTable, filters: [] },
    { reset: resetStep5Form, render: renderStep5DosenBlockTable, filters: [] },
  ];
  for (let step = 1; step <= 5; step++) {
    const { reset, render, filters } = wizardForms[step - 1];
    const form = get(`s${step}SubmitBtn`).form;
    const refresh = () => syncWizardForm(step);
    listen(form, 'input', refresh);
    listen(form, 'change', refresh);
    listen(get(`s${step}ClearBtn`), 'click', () => {
      reset();
      form.querySelector('input:not([type="hidden"]), select')?.focus();
    });
    const card = wizardList(step);
    for (const [id, event] of filters) listen(get(id), event, () => { render(); syncSelection(step); });
    listen(card, 'change', (event) => {
      if (event.target.matches('.wizard-row-choice')) syncSelection(step);
    });
    listen(card, 'click', (event) => {
      const action = event.target.closest('[data-select-action]')?.dataset.selectAction;
      if (!action || state.pendingWrites || state.loadStatus !== 'ready') return;
      if (action === 'delete') {
        requestDeleteRows(step, [...(state.wizard.selections.get(step) || [])]);
        return;
      }
      if (action === 'all') card.querySelectorAll('.wizard-row-choice').forEach((input) => { input.checked = true; });
      else {
        if (action === 'start') state.wizard.selections.set(step, new Set());
        else state.wizard.selections.delete(step);
        render();
      }
      syncSelection(step);
      if (action === 'start') card.querySelector('[data-select-action="cancel"]').focus();
      if (action === 'cancel') card.querySelector('[data-select-action="start"]').focus();
      if (action === 'all') card.querySelector('[data-select-action="delete"]').focus();
    });
  }

  function setSolverClock(value = '', message = '', finished = false) {
    const timer = get('solverTimer');
    timer.hidden = !value;
    timer.textContent = value;
    timer.classList.toggle('is-result', finished);
    get('solverTimeoutSelect').hidden = Boolean(value);
    get('solverTimerLabel').hidden = Boolean(value);
    get('optimizeProgressMsg').textContent = message;
    get('solverChangeLimit').hidden = !finished;
  }

  function appendSolverLog(message) {
    const terminal = get('solverLog');
    const follow = terminal.scrollHeight - terminal.clientHeight - terminal.scrollTop < 24;
    terminal.append(`${message}\n`);
    if (follow) terminal.scrollTop = terminal.scrollHeight;
  }

  async function streamOptimization(payload, onEvent) {
    const response = await fetch(`${API_BASE}/schedules/generate/stream`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: lifecycle.signal,
    });
    if (!response.ok || !response.body) {
      const error = await response.json().catch(() => null);
      throw new Error(typeof error?.detail === 'string' ? error.detail : `Gagal memulai optimasi (${response.status}).`);
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let remaining = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        remaining += value;
        const lines = remaining.split('\n');
        remaining = lines.pop();
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line);
          if (event.event === 'error') throw new Error(event.message);
          if (event.event === 'result') return event.batch;
          onEvent(event);
        }
      }
      throw new Error('Koneksi solver terputus sebelum hasil diterima.');
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  listen(get('solverTimeoutSelect'), 'input', renderStep6Summary);
  listen(get('solverChangeLimit'), 'click', () => {
    setSolverClock();
    get('solverTimeoutSelect').focus();
  });
  listen(get("btnRunOptimize"), "click", async () => {
    const workspace = getActiveWorkspace();
    if (!workspace || state.loadStatus !== "ready" || state.pendingWrites) return;
    const master = state.overview.master;
    if (!master.assignments_input.length || master.assignments_input.some((row) => assignmentIssue(row, master))) return;
    const limit = get('solverTimeoutSelect');
    if (!limit.validity.valid) return;
    const maxTime = limit.valueAsNumber;
    const { type: semesterType, tahun_akademik: tahunAkademik } = workspace;
    const label = (get("genHistoryLabel").value || "").trim() || `Jadwal ${semesterType} ${tahunAkademik}`;

    const btn = get("btnRunOptimize");
    const successBox = get("genSuccessBox");
    let timer;
    let outcome;
    const stopClock = () => { clearInterval(timer); timers.delete(timer); };
    const clockText = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    successBox.style.display = 'none';
    get('solverLog').replaceChildren();
    setSolverClock(clockText(maxTime), 'Menyiapkan model CP-SAT…');
    btn.disabled = true;
    get('genHistoryLabel').disabled = true;

    state.pendingWrites += 1;
    try {
      const batch = await streamOptimization({
          nama: label,
          workspace_id: workspace.id,
          semester_akademik: semesterType,
          tahun_ajaran: tahunAkademik,
          semesters: semesterType === "Genap" ? [2, 4, 6, 8] : [1, 3, 5, 7],
          use_ml_warmstart: true,
          use_ml_clustering: true,
          time_limit_seconds: maxTime,
          inputs: {
            room_ids: master.rooms.map((row) => row.id),
            assignments: master.assignments_input.map(({ course_id, class_id, lecturer_id }) => ({ course_id, class_id, lecturer_id })),
            room_blocks: master.room_blocks,
            lecturer_unavailability: master.lecturer_unavailability,
          },
      }, (event) => {
        if (event.event === 'log') appendSolverLog(event.message);
        if (event.event === 'search_start') {
          const deadline = performance.now() + maxTime * 1000;
          setSolverClock(clockText(maxTime), 'CP-SAT sedang mencari solusi…');
          const update = () => {
            const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
            get('solverTimer').textContent = clockText(seconds);
            if (!seconds) get('optimizeProgressMsg').textContent = 'Batas waktu tercapai. Menunggu status akhir…';
          };
          timer = setInterval(update, 250);
          timers.add(timer);
        }
        if (event.event === 'search_end') {
          stopClock();
          outcome = event;
          workspace.lastSolve = { status: event.status, duration: event.duration, date: event.date };
          saveWorkspacesToStorage();
          setSolverClock(event.status, ['OPTIMAL', 'FEASIBLE'].includes(event.status) ? 'Menyimpan jadwal…' : 'Tidak ada jadwal yang disimpan.');
          appendSolverLog(`Status CP-SAT: ${event.status} (${formatDuration(event.duration)})`);
          renderDashboard();
        }
      });
      setSolverClock(batch.solver_status, 'Hasil berhasil disimpan.', true);
      workspace.activeBatchId = batch.id;
      state.activeBatchId = batch.id;
      state.batches = [batch, ...state.batches.filter((entry) => entry.id !== batch.id)];
      state.overview.batch = batch;
      state.assignments = batch.items.map(mapScheduleItemToAssignment);
      state.wizard.completedSteps.add(6);
      workspace.completedSteps = [...state.wizard.completedSteps];
      saveWorkspacesToStorage();
      updateWizardStepperUI();
      showToast("Jadwal baru berhasil disimpan ke workspace ini.", "success");
      resetScheduleFilters();
      saveScheduleFilters();
      refreshWorkspaceInputs();
      successBox.style.display = "flex";
    } catch (err) {
      if (lifecycle.signal.aborted) return;
      setSolverClock(outcome?.status || 'GAGAL', err.message || 'Optimasi gagal.', true);
      appendSolverLog(err.message || 'Optimasi gagal.');
      showToast(err.message, "error");
    } finally {
      stopClock();
      state.pendingWrites -= 1;
      if (!lifecycle.signal.aborted) {
        get('genHistoryLabel').disabled = false;
        renderStep6Summary();
      }
    }
  });

  listen(get("btnViewGeneratedResult"), "click", () => {
    switchTab("jadwal", { focus: true });
  });

  loadPortalData();
  return {
    enterWorkspace,
    deleteWorkspace: deleteWorkspaceById,
    openNewWorkspace: openNewWorkspaceModal,
    exitWorkspace: showWorkspaceLanding,
    switchTab: (tab) => switchTab(tab, { focus: true }),
    reload: loadPortalData,
    exportSchedule,
    notify: showToast,
    dispose() {
      lifecycle.abort();
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      get('toastContainer').replaceChildren();
      get('sidebarAlerts').replaceChildren();
      const dialog = get('workspaceImportDialog');
      dialog.onclose = null;
      if (dialog.open) dialog.close();
      get('workspaceImportForm').onsubmit = null;
      get('workspaceImportForm').onchange = null;
      get('importSearch').oninput = null;
      get('importSelectAll').onclick = null;
    },
  };
}
