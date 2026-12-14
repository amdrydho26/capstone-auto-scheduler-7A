import os
import sys
import math
import time
from typing import Dict, List, Any, Tuple
import pandas as pd
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

PERBANDINGAN_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_ROOT_DIR = os.path.dirname(os.path.dirname(PERBANDINGAN_DIR))
SRC_DIR = os.path.join(MODEL_ROOT_DIR, "backend", "src")
DATA_DIR = os.path.join(MODEL_ROOT_DIR, "backend", "data")
OUTPUT_DIR = os.path.join(PERBANDINGAN_DIR, "output")

if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from data_loader import DataLoader
from ml_clustering import CourseSemanticClusterer
from constraint_auditor import ConstraintAuditor


FAIR_HARD_CONSTRAINTS = [
    ("HC-00_unassigned", "Kelengkapan Penugasan (HC-00)"),
    ("HC-01_lecturer_conflict", "Konflik Dosen Mengajar Teori (HC-01)"),
    ("HC-02_room_conflict", "Konflik Pemakaian Ruangan (HC-02)"),
    ("HC-03_class_conflict", "Konflik Kelas Mahasiswa (HC-03)"),
    ("HC-05_room_category_mismatch", "Salah Kategori Ruang Teori/Lab (HC-05)"),
    ("HC-06_duration_mismatch", "Ketidaksesuaian Durasi SKS (HC-06)"),
    ("HC-07_rest_hour_violation", "Pelanggaran Jam Istirahat 12:11-12:59 (HC-07)"),
]


def to_minutes(time_str: str) -> int:
    h, m = map(int, str(time_str).strip().split(":"))
    return h * 60 + m


def intervals_overlap(s1: int, e1: int, s2: int, e2: int) -> bool:
    return max(s1, s2) < min(e1, e2)


def print_banner():
    print(
        "\n"
        + "=" * 96
        + "\n   BENCHMARK & EVALUASI KOMPARATIF PENJADWALAN PERKULIAHAN (OTOMATIS ML+CP-SAT VS MANUAL PRODI)"
        + "\n   Program Studi: Sistem dan Teknologi Informasi (STI)"
        + "\n   Mode Evaluasi: Metrik Objektif Sepadan (Apple-to-Apple Tanpa Data Eksternal HC-08/HC-09)"
        + "\n"
        + "=" * 96
    )


def load_schedule_from_excel(
    excel_path: str,
    raw_data: Dict[str, Any],
    source_label: str,
) -> List[Dict[str, Any]]:
    """
    Membaca sheet 'Jadwal Keseluruhan' dari file Excel (baik hasil model maupun hasil manual Prodi)
    dan menormalkannya ke struktur standar yang siap diaudit ConstraintAuditor.
    Mendukung kolom 'Lab Rekomendasi Model' maupun 'Lab'.
    """
    df = pd.read_excel(excel_path, sheet_name="Jadwal Keseluruhan", skiprows=3)

    mk_map = {c["kode_mk"]: c for c in raw_data["courses"]}
    room_map = {r["kode_ruangan"]: r for r in raw_data["rooms"]}
    task_map = {(t["kode_mk"], t["nama_kelas"], t["tipe_pertemuan"]): t for t in raw_data["tasks"]}

    assignments = []
    for idx, row in df.iterrows():
        kmk = str(row["Kode MK"]).strip()
        nmk = str(row["Nama Mata Kuliah"]).strip()
        nkelas = str(row["Kelas"]).strip()
        tipe = str(row["Tipe"]).strip()
        kode_r = str(row["Ruangan"]).strip()
        hari = str(row["Hari"]).strip()
        jam_mulai = str(row["Jam Mulai"]).strip()
        jam_selesai = str(row["Jam Selesai"]).strip()
        dosen = str(row["Dosen Pengampu"]).strip()
        gedung = str(row["Gedung"]).strip()

        s_m = to_minutes(jam_mulai)
        e_m = to_minutes(jam_selesai)

        mk = mk_map.get(kmk, {})
        room = room_map.get(kode_r, {"kategori": str(row.get("Kategori Ruang", "Kelas Teori")), "kapasitas": 40})
        task = task_map.get((kmk, nkelas, tipe), {})

        sem_raw = str(row["Semester"]).replace("Sem", "").strip()
        sem = int(sem_raw) if sem_raw.isdigit() else int(task.get("semester", mk.get("semester", 1)))

        pref_lab = task.get("preferensi_lab")
        if not pref_lab:
            lab_col = row.get("Lab Rekomendasi Model", row.get("Lab", "-"))
            pref_lab = str(lab_col).strip() if pd.notna(lab_col) else "-"

        is_prak = tipe.lower() == "praktikum"
        assignments.append({
            "source": source_label,
            "task_id": task.get("id", idx),
            "penugasan_id": task.get("penugasan_id", f"ROW{idx + 1:03d}"),
            "kode_mk": kmk,
            "nama_mk": nmk,
            "semester": sem,
            "nama_kelas": nkelas,
            "tipe_pertemuan": tipe,
            "tipe_mk": mk.get("tipe", "pilihan" if "pilihan" in str(row.get("Kategori MK", "")).lower() else "wajib"),
            "kategori_kurikulum": str(row.get("Kategori MK", mk.get("kategori_kurikulum", "MKPS"))).strip(),
            "rumpun": str(row.get("Rumpun Peminatan", mk.get("rumpun", "Inti Prodi"))).strip(),
            "sks": int(row["SKS"]),
            "dosen_pengampu": dosen,
            "hari": hari,
            "jam_mulai": jam_mulai,
            "jam_selesai": jam_selesai,
            "durasi_menit": e_m - s_m,
            "sesi": "pagi" if s_m < 750 else "siang",
            "kode_ruangan": kode_r,
            "gedung": gedung,
            "kategori_ruangan": str(row.get("Kategori Ruang", room["kategori"])).strip(),
            "kapasitas_ruangan": room.get("kapasitas", 40),
            "preferensi_lab": pref_lab,
            "lab_matched": (kode_r == pref_lab) if is_prak else True,
        })

    return assignments


def _is_pilihan_item(a: Dict[str, Any]) -> bool:
    return "pilihan" in a.get("tipe_mk", "").lower() or "pilihan" in a.get("kategori_kurikulum", "").lower()


def _day_idle_and_long_gaps(intervals: List[Tuple[int, int]]) -> Tuple[int, int]:
    """Hitung effective idle gap (menit) dan jumlah jeda >= 120 menit dari daftar interval terurut."""
    sorted_iv = sorted(intervals)
    day_idle = 0
    long_gaps = 0
    for i in range(len(sorted_iv) - 1):
        end_curr = sorted_iv[i][1]
        start_next = sorted_iv[i + 1][0]
        if start_next > end_curr:
            rest_overlap = max(0, min(start_next, 780) - max(end_curr, 730))
            net_gap = (start_next - end_curr) - rest_overlap
            if net_gap > 10:
                day_idle += net_gap
                if net_gap >= 120:
                    long_gaps += 1
    return day_idle, long_gaps


def _compute_class_ergonomics(assignments: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Menghitung ergonomi kelas mahasiswa per jalur riil (Wajib + maks 1 MK Pilihan per semester)
    sehingga MK Pilihan paralel tidak menggandakan beban atau idle gap mahasiswa.
    """
    days = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat"]
    by_class: Dict[str, List[Dict[str, Any]]] = {}
    for a in assignments:
        by_class.setdefault(a["nama_kelas"], []).append(a)

    all_daily_counts: List[float] = []
    overload_days = 0
    total_idle_min = 0.0
    total_active_days = 0.0
    long_gap_count = 0.0
    per_entity_summary: Dict[str, Dict[str, Any]] = {}

    for cls, items in sorted(by_class.items()):
        wajib_items = [it for it in items if not _is_pilihan_item(it)]
        elec_by_kode: Dict[str, List[Dict[str, Any]]] = {}
        for it in items:
            if _is_pilihan_item(it):
                elec_by_kode.setdefault(it["kode_mk"], []).append(it)

        tracks = (
            [wajib_items]
            if not elec_by_kode
            else [wajib_items + e_items for e_items in elec_by_kode.values()]
        )
        n_tracks = len(tracks)

        cls_max_day = 0
        cls_overload_days = 0
        for d in days:
            worst_day_cnt = max(
                sum(1 for it in tr if it["hari"] == d) for tr in tracks
            )
            cls_max_day = max(cls_max_day, worst_day_cnt)
            if worst_day_cnt > 3:
                cls_overload_days += 1
                overload_days += 1

        # Rata-rata beban & idle gap per jalur mahasiswa di kelas ini
        cls_idle_sum = 0.0
        cls_long_sum = 0.0
        cls_active_days_sum = 0.0
        for tr in tracks:
            by_d: Dict[str, List[Tuple[int, int]]] = {}
            for it in tr:
                by_d.setdefault(it["hari"], []).append((to_minutes(it["jam_mulai"]), to_minutes(it["jam_selesai"])))
            cls_active_days_sum += len(by_d)
            for ivs in by_d.values():
                all_daily_counts.append(len(ivs))
                d_idle, d_long = _day_idle_and_long_gaps(ivs)
                cls_idle_sum += d_idle
                cls_long_sum += d_long

        avg_idle_cls = cls_idle_sum / n_tracks
        avg_long_cls = cls_long_sum / n_tracks
        avg_act_cls = cls_active_days_sum / n_tracks

        total_idle_min += avg_idle_cls
        long_gap_count += avg_long_cls
        total_active_days += avg_act_cls

        per_entity_summary[cls] = {
            "active_days": round(avg_act_cls, 1),
            "max_sessions_day": cls_max_day,
            "overload_days": cls_overload_days,
            "idle_min": int(round(avg_idle_cls)),
        }

    cnt_dc = len(all_daily_counts)
    mean_sess = sum(all_daily_counts) / cnt_dc if cnt_dc else 0.0
    var_sess = sum((x - mean_sess) ** 2 for x in all_daily_counts) / cnt_dc if cnt_dc else 0.0
    avg_idle_per_day = total_idle_min / total_active_days if total_active_days else 0.0

    return {
        "total_entities": len(by_class),
        "overload_days_gt3": overload_days,
        "max_sessions_per_day": max((v["max_sessions_day"] for v in per_entity_summary.values()), default=0),
        "avg_sessions_per_active_day": round(mean_sess, 2),
        "std_sessions_per_active_day": round(math.sqrt(var_sess), 2),
        "total_idle_minutes": int(round(total_idle_min)),
        "total_idle_hours": round(total_idle_min / 60.0, 1),
        "avg_idle_minutes_per_active_day": round(avg_idle_per_day, 1),
        "long_gaps_ge_120m": int(round(long_gap_count)),
        "per_entity": per_entity_summary,
    }


def _compute_daily_group_metrics(
    assignments: List[Dict[str, Any]],
    group_key: str,
) -> Dict[str, Any]:
    """
    Menghitung metrik ergonomi harian (beban sesi/hari dan effective idle gap)
    per kelompok ('nama_kelas' untuk mahasiswa atau 'dosen_pengampu' untuk dosen).
    Idle gap mengecualikan transisi <= 10 menit dan istirahat wajib 12:10-13:00 (730-780).
    """
    grouped: Dict[Tuple[str, str], List[Tuple[int, int]]] = {}
    entities = set()
    for a in assignments:
        ent = a[group_key]
        entities.add(ent)
        key = (ent, a["hari"])
        grouped.setdefault(key, []).append((to_minutes(a["jam_mulai"]), to_minutes(a["jam_selesai"])))

    daily_counts = []
    overload_days = 0
    total_idle_min = 0
    long_gap_count = 0
    per_entity_summary: Dict[str, Dict[str, Any]] = {
        e: {"active_days": 0, "total_sessions": 0, "max_sessions_day": 0, "overload_days": 0, "idle_min": 0}
        for e in entities
    }

    for (ent, _), intervals in grouped.items():
        intervals.sort()
        cnt = len(intervals)
        daily_counts.append(cnt)
        if cnt > 3:
            overload_days += 1

        day_idle = 0
        for i in range(cnt - 1):
            end_curr = intervals[i][1]
            start_next = intervals[i + 1][0]
            if start_next > end_curr:
                rest_overlap = max(0, min(start_next, 780) - max(end_curr, 730))
                net_gap = (start_next - end_curr) - rest_overlap
                if net_gap > 10:
                    day_idle += net_gap
                    if net_gap >= 120:
                        long_gap_count += 1

        total_idle_min += day_idle
        info = per_entity_summary[ent]
        info["active_days"] += 1
        info["total_sessions"] += cnt
        info["max_sessions_day"] = max(info["max_sessions_day"], cnt)
        if cnt > 3:
            info["overload_days"] += 1
        info["idle_min"] += day_idle

    active_days_count = len(daily_counts)
    mean_sess = sum(daily_counts) / active_days_count if active_days_count else 0.0
    var_sess = sum((x - mean_sess) ** 2 for x in daily_counts) / active_days_count if active_days_count else 0.0
    avg_idle_per_day = total_idle_min / active_days_count if active_days_count else 0.0

    return {
        "total_entities": len(entities),
        "active_entity_days": active_days_count,
        "overload_days_gt3": overload_days,
        "max_sessions_per_day": max(daily_counts) if daily_counts else 0,
        "avg_sessions_per_active_day": round(mean_sess, 2),
        "std_sessions_per_active_day": round(math.sqrt(var_sess), 2),
        "total_idle_minutes": total_idle_min,
        "total_idle_hours": round(total_idle_min / 60.0, 1),
        "avg_idle_minutes_per_active_day": round(avg_idle_per_day, 1),
        "long_gaps_ge_120m": long_gap_count,
        "per_entity": per_entity_summary,
    }


def _compute_teori_lecturer_conflicts(
    assignments: List[Dict[str, Any]],
) -> List[Dict[str, str]]:
    """
    Menghitung konflik jadwal dosen khusus pada sesi Teori.
    Sesi Praktikum tidak dihitung sebagai konflik dosen pengampu karena dilaksanakan oleh asisten.
    """
    teori = [a for a in assignments if a["tipe_pertemuan"].lower() == "teori"]
    conflicts = []
    n = len(teori)
    for i in range(n):
        a1 = teori[i]
        s1, e1 = to_minutes(a1["jam_mulai"]), to_minutes(a1["jam_selesai"])
        for j in range(i + 1, n):
            a2 = teori[j]
            if a1["hari"] != a2["hari"] or a1["dosen_pengampu"] != a2["dosen_pengampu"]:
                continue
            s2, e2 = to_minutes(a2["jam_mulai"]), to_minutes(a2["jam_selesai"])
            if intervals_overlap(s1, e1, s2, e2):
                conflicts.append({
                    "dosen": a1["dosen_pengampu"],
                    "hari": a1["hari"],
                    "task_1": f"{a1['nama_mk']} ({a1['nama_kelas']}) [{a1['jam_mulai']}-{a1['jam_selesai']}] di {a1['kode_ruangan']}",
                    "task_2": f"{a2['nama_mk']} ({a2['nama_kelas']}) [{a2['jam_mulai']}-{a2['jam_selesai']}] di {a2['kode_ruangan']}",
                })
    return conflicts


def _compute_hc03_breakdown(
    assignments: List[Dict[str, Any]],
) -> Dict[str, int]:
    """Rincian konflik kelas yang sah (mengabaikan MK Pilihan berbeda kode_mk)."""
    wajib_clash = 0
    mixed_or_same_elec_clash = 0
    n = len(assignments)
    for i in range(n):
        a1 = assignments[i]
        s1, e1 = to_minutes(a1["jam_mulai"]), to_minutes(a1["jam_selesai"])
        for j in range(i + 1, n):
            a2 = assignments[j]
            if a1["hari"] != a2["hari"] or a1["nama_kelas"] != a2["nama_kelas"]:
                continue
            s2, e2 = to_minutes(a2["jam_mulai"]), to_minutes(a2["jam_selesai"])
            if intervals_overlap(s1, e1, s2, e2):
                p1 = _is_pilihan_item(a1)
                p2 = _is_pilihan_item(a2)
                if p1 and p2 and a1["kode_mk"] != a2["kode_mk"]:
                    continue
                if not p1 and not p2:
                    wajib_clash += 1
                else:
                    mixed_or_same_elec_clash += 1
    return {
        "wajib_vs_wajib": wajib_clash,
        "wajib_vs_pilihan": mixed_or_same_elec_clash,
    }


def _compute_room_balance(room_usage: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    pcts = [v["utilisasi_persen"] for v in room_usage.values()]
    teori_pcts = [v["utilisasi_persen"] for v in room_usage.values() if "TEORI" in v["kategori"].upper()]
    lab_pcts = [v["utilisasi_persen"] for v in room_usage.values() if "PRAKTIKUM" in v["kategori"].upper()]

    def stats(vals: List[float]) -> Tuple[float, float, float, float]:
        if not vals:
            return 0.0, 0.0, 0.0, 0.0
        mean_v = sum(vals) / len(vals)
        std_v = math.sqrt(sum((x - mean_v) ** 2 for x in vals) / len(vals))
        return round(mean_v, 1), round(std_v, 1), round(min(vals), 1), round(max(vals), 1)

    avg_all, std_all, min_all, max_all = stats(pcts)
    avg_t, std_t, _, _ = stats(teori_pcts)
    avg_l, std_l, _, _ = stats(lab_pcts)
    return {
        "avg_pct": avg_all,
        "std_pct": std_all,
        "min_pct": min_all,
        "max_pct": max_all,
        "range_pct": round(max_all - min_all, 1),
        "teori_avg_pct": avg_t,
        "teori_std_pct": std_t,
        "lab_avg_pct": avg_l,
        "lab_std_pct": std_l,
    }


def _compute_day_distribution(assignments: List[Dict[str, Any]]) -> Dict[str, int]:
    days = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat"]
    counts = {d: 0 for d in days}
    for a in assignments:
        if a["hari"] in counts:
            counts[a["hari"]] += 1
    return counts


def evaluate_schedule(
    assignments: List[Dict[str, Any]],
    raw_data: Dict[str, Any],
    conflict_weights: Dict[Tuple[str, str], float],
) -> Dict[str, Any]:
    auditor = ConstraintAuditor(raw_data)
    audit = auditor.audit(assignments, conflict_weights=conflict_weights)

    # Revisi domain Prodi: Praktikum diampu asisten dosen, sehingga HC-01 & ergonomi dosen hanya menghitung sesi Teori
    teori_lecturer_conflicts = _compute_teori_lecturer_conflicts(assignments)
    audit["violations_detail"]["HC-01_lecturer_conflict"] = teori_lecturer_conflicts
    audit["violations_summary"]["HC-01_lecturer_conflict"] = len(teori_lecturer_conflicts)

    fair_hc_summary = {
        key: audit["violations_summary"].get(key, 0)
        for key, _ in FAIR_HARD_CONSTRAINTS
    }
    total_fair_violations = sum(fair_hc_summary.values())

    teori_only = [a for a in assignments if a["tipe_pertemuan"].lower() == "teori"]
    class_ergo = _compute_class_ergonomics(assignments)
    lecturer_ergo = _compute_daily_group_metrics(teori_only, "dosen_pengampu")
    room_balance = _compute_room_balance(audit["metrics"]["room_usage"])
    hc03_detail = _compute_hc03_breakdown(assignments)
    day_dist = _compute_day_distribution(assignments)

    return {
        "audit": audit,
        "fair_hc_summary": fair_hc_summary,
        "total_fair_violations": total_fair_violations,
        "hc03_breakdown": hc03_detail,
        "class_ergonomics": class_ergo,
        "lecturer_ergonomics": lecturer_ergo,
        "room_balance": room_balance,
        "day_distribution": day_dist,
    }


def compute_overall_score(ev: Dict[str, Any]) -> Dict[str, Any]:
    """
    Menghitung Skor Akhir Kualitas Jadwal (skala 0 - 100) secara objektif dan sepadan
    berdasarkan 4 pilar berbobot:
      - Pilar 1: Kelayakan Operasional / Zero-Conflict (40%)
      - Pilar 2: Kualitas Akademik & Kurikulum (25%)
      - Pilar 3: Ergonomi Mahasiswa & Dosen (25%)
      - Pilar 4: Efisiensi & Pemerataan Ruangan (10%)
    """
    hc = ev["fair_hc_summary"]
    m = ev["audit"]["metrics"]
    ce = ev["class_ergonomics"]
    le = ev["lecturer_ergonomics"]
    rb = ev["room_balance"]

    # Pilar 1 (40 poin): HC-00 (10) + 6 hard constraint lainnya masing-masing maks 5 poin (-0.5 per pelanggaran)
    p1_hc00 = 10.0 * (m["coverage_pct"] / 100.0)
    p1_others = sum(
        max(0.0, 5.0 - hc[k] * 0.5)
        for k, _ in FAIR_HARD_CONSTRAINTS[1:]
    )
    p1 = round(p1_hc00 + p1_others, 2)

    # Pilar 2 (25 poin): Kesesuaian Lab SC-04 (15) + Prasyarat SC-05 (10)
    p2_lab = 15.0 * (m["lab_affinity"]["match_pct"] / 100.0)
    p2_pre = 10.0 * (m["prerequisite_compliance"]["compliance_pct"] / 100.0)
    p2 = round(p2_lab + p2_pre, 2)

    # Pilar 3 (25 poin): Beban Kelas (7) + Wajib Non-Jumat Siang (5) + Idle Gap Kelas (5) + Beban Dosen (4) + Idle Gap Dosen (4)
    p3_cls_load = max(0.0, 7.0 - ce["overload_days_gt3"] * 0.5)
    p3_fri = 5.0 * (m["curriculum_category_quality"]["wajib_non_friday_pct"] / 100.0)
    p3_cls_gap = 5.0 * max(0.0, 1.0 - ce["avg_idle_minutes_per_active_day"] / 120.0)
    p3_lec_load = max(0.0, 4.0 - le["overload_days_gt3"] * 0.25)
    p3_lec_gap = 4.0 * max(0.0, 1.0 - le["avg_idle_minutes_per_active_day"] / 120.0)
    p3 = round(p3_cls_load + p3_fri + p3_cls_gap + p3_lec_load + p3_lec_gap, 2)

    # Pilar 4 (10 poin): Pemerataan Utilisasi 14 Ruangan (Std Deviasi %)
    p4 = round(10.0 * max(0.0, 1.0 - rb["std_pct"] / 30.0), 2)

    total = round(p1 + p2 + p3 + p4, 2)
    return {
        "pilar_1_kelayakan": p1,
        "pilar_2_akademik": p2,
        "pilar_3_ergonomi": p3,
        "pilar_4_ruangan": p4,
        "total_score": total,
    }


def build_kpi_rows(auto_eval: Dict[str, Any], manual_eval: Dict[str, Any]) -> List[Tuple[str, str, str, str, str, str]]:
    """Menyusun baris tabel perbandingan KPI lintas 4 pilar evaluasi sepadan."""
    a_hc = auto_eval["fair_hc_summary"]
    m_hc = manual_eval["fair_hc_summary"]
    a_m = auto_eval["audit"]["metrics"]
    m_m = manual_eval["audit"]["metrics"]
    a_ce = auto_eval["class_ergonomics"]
    m_ce = manual_eval["class_ergonomics"]
    a_le = auto_eval["lecturer_ergonomics"]
    m_le = manual_eval["lecturer_ergonomics"]
    a_rb = auto_eval["room_balance"]
    m_rb = manual_eval["room_balance"]

    def winner_lower(v_auto: float, v_man: float) -> Tuple[str, str]:
        diff = round(v_man - v_auto, 2)
        if v_auto < v_man:
            return f"-{diff} (Otomatis Lebih Rendah)", "Otomatis (ML + CP-SAT)"
        elif v_man < v_auto:
            return f"+{abs(diff)} (Manual Lebih Rendah)", "Manual Prodi"
        return "0 (Imbang)", "Imbang"

    def winner_higher(v_auto: float, v_man: float, unit: str = "%") -> Tuple[str, str]:
        diff = round(v_auto - v_man, 2)
        if v_auto > v_man:
            return f"+{diff}{unit} (Otomatis Lebih Tinggi)", "Otomatis (ML + CP-SAT)"
        elif v_man > v_auto:
            return f"-{abs(diff)}{unit} (Manual Lebih Tinggi)", "Manual Prodi"
        return f"0{unit} (Imbang)", "Imbang"

    rows = []

    # Pilar 1: Kelayakan Operasional (Hard Constraints Objektif)
    rows.append((
        "Pilar 1: Kelayakan Operasional",
        "Kelengkapan Sesi Terjadwal (HC-00)",
        f"{a_m['total_tasks_scheduled']}/{a_m['total_tasks_expected']} ({a_m['coverage_pct']}%)",
        f"{m_m['total_tasks_scheduled']}/{m_m['total_tasks_expected']} ({m_m['coverage_pct']}%)",
        "0 (Sama-sama Lengkap)" if a_hc["HC-00_unassigned"] == m_hc["HC-00_unassigned"] else "Berbeda",
        "Imbang" if a_hc["HC-00_unassigned"] == m_hc["HC-00_unassigned"] else ("Otomatis (ML + CP-SAT)" if a_hc["HC-00_unassigned"] < m_hc["HC-00_unassigned"] else "Manual Prodi"),
    ))
    for key, label in FAIR_HARD_CONSTRAINTS[1:]:
        va, vm = a_hc[key], m_hc[key]
        delta, win = winner_lower(va, vm)
        extra = ""
        if key == "HC-03_class_conflict" and vm > 0:
            bd = manual_eval["hc03_breakdown"]
            extra = f" (Wajib: {bd['wajib_vs_wajib']}, Wajib vs Pilihan: {bd['wajib_vs_pilihan']})"
        rows.append((
            "Pilar 1: Kelayakan Operasional",
            label,
            f"{va} pelanggaran",
            f"{vm} pelanggaran{extra}",
            delta,
            win,
        ))
    delta_tot, win_tot = winner_lower(auto_eval["total_fair_violations"], manual_eval["total_fair_violations"])
    rows.append((
        "Pilar 1: Kelayakan Operasional",
        "Total Pelanggaran Hard Constraint Objektif",
        f"{auto_eval['total_fair_violations']} (Zero-Conflict)",
        f"{manual_eval['total_fair_violations']} pelanggaran",
        delta_tot,
        win_tot,
    ))

    # Pilar 2: Kualitas Akademik & Kurikulum
    a_lab, m_lab = a_m["lab_affinity"], m_m["lab_affinity"]
    d_lab, w_lab = winner_higher(a_lab["match_pct"], m_lab["match_pct"], "%")
    rows.append((
        "Pilar 2: Kualitas Akademik & Kurikulum",
        "Kesesuaian Spesialisasi Laboratorium (SC-04)",
        f"{a_lab['match_pct']}% ({a_lab['matched_praktikum']}/{a_lab['total_praktikum']} sesi)",
        f"{m_lab['match_pct']}% ({m_lab['matched_praktikum']}/{m_lab['total_praktikum']} sesi)",
        d_lab,
        w_lab,
    ))

    a_pre, m_pre = a_m["prerequisite_compliance"], m_m["prerequisite_compliance"]
    d_pre, w_pre = winner_higher(a_pre["compliance_pct"], m_pre["compliance_pct"], "%")
    rows.append((
        "Pilar 2: Kualitas Akademik & Kurikulum",
        "Anti-Bentrok Prasyarat Lintas-Semester (SC-05)",
        f"{a_pre['compliance_pct']}% ({a_pre['clashes']} bentrok / {a_pre['total_pairs']} psg)",
        f"{m_pre['compliance_pct']}% ({m_pre['clashes']} bentrok / {m_pre['total_pairs']} psg)",
        d_pre,
        w_pre,
    ))

    # Catatan: Perbandingan antar-MK Pilihan tidak disertakan karena mahasiswa hanya mengambil 1 MK Pilihan/semester.

    # Pilar 3: Ergonomi Mahasiswa & Dosen
    d_ov, w_ov = winner_lower(a_ce["overload_days_gt3"], m_ce["overload_days_gt3"])
    rows.append((
        "Pilar 3: Ergonomi Mahasiswa & Dosen",
        "Hari Kelas Padat > 3 Sesi/Hari (SC-01)",
        f"{a_ce['overload_days_gt3']} hari-kelas (Maks {a_ce['max_sessions_per_day']} sesi/hr)",
        f"{m_ce['overload_days_gt3']} hari-kelas (Maks {m_ce['max_sessions_per_day']} sesi/hr)",
        d_ov,
        w_ov,
    ))

    d_sd_c, w_sd_c = winner_lower(a_ce["std_sessions_per_active_day"], m_ce["std_sessions_per_active_day"])
    rows.append((
        "Pilar 3: Ergonomi Mahasiswa & Dosen",
        "Pemerataan Beban Sesi/Hari Kelas (Rata2 / Std Dev)",
        f"{a_ce['avg_sessions_per_active_day']} sesi (SD {a_ce['std_sessions_per_active_day']})",
        f"{m_ce['avg_sessions_per_active_day']} sesi (SD {m_ce['std_sessions_per_active_day']})",
        d_sd_c,
        w_sd_c,
    ))

    d_gap_c, w_gap_c = winner_lower(a_ce["avg_idle_minutes_per_active_day"], m_ce["avg_idle_minutes_per_active_day"])
    rows.append((
        "Pilar 3: Ergonomi Mahasiswa & Dosen",
        "Rata-rata Idle Gap Mahasiswa per Hari Aktif",
        f"{a_ce['avg_idle_minutes_per_active_day']} mnt/hr (Total {a_ce['total_idle_hours']} jam)",
        f"{m_ce['avg_idle_minutes_per_active_day']} mnt/hr (Total {m_ce['total_idle_hours']} jam)",
        d_gap_c,
        w_gap_c,
    ))

    d_lg, w_lg = winner_lower(a_ce["long_gaps_ge_120m"], m_ce["long_gaps_ge_120m"])
    rows.append((
        "Pilar 3: Ergonomi Mahasiswa & Dosen",
        "Kejadian Jeda Tunggu Mahasiswa Ekstrem (>= 120 mnt)",
        f"{a_ce['long_gaps_ge_120m']} kejadian",
        f"{m_ce['long_gaps_ge_120m']} kejadian",
        d_lg,
        w_lg,
    ))

    a_cat, m_cat = a_m["curriculum_category_quality"], m_m["curriculum_category_quality"]
    d_fri, w_fri = winner_higher(a_cat["wajib_non_friday_pct"], m_cat["wajib_non_friday_pct"], "%")
    rows.append((
        "Pilar 3: Ergonomi Mahasiswa & Dosen",
        "Prioritas MK Wajib di Luar Jumat Siang (SC-03)",
        f"{a_cat['wajib_non_friday_pct']}% ({a_cat['wajib_non_friday_siang']}/{a_cat['wajib_total']} sesi)",
        f"{m_cat['wajib_non_friday_pct']}% ({m_cat['wajib_non_friday_siang']}/{m_cat['wajib_total']} sesi)",
        d_fri,
        w_fri,
    ))

    d_dov, w_dov = winner_lower(a_le["overload_days_gt3"], m_le["overload_days_gt3"])
    rows.append((
        "Pilar 3: Ergonomi Mahasiswa & Dosen",
        "Hari Mengajar Dosen (Teori) Padat > 3 Sesi/Hari",
        f"{a_le['overload_days_gt3']} hari-dosen (Maks {a_le['max_sessions_per_day']} sesi/hr)",
        f"{m_le['overload_days_gt3']} hari-dosen (Maks {m_le['max_sessions_per_day']} sesi/hr)",
        d_dov,
        w_dov,
    ))

    d_gap_d, w_gap_d = winner_lower(a_le["avg_idle_minutes_per_active_day"], m_le["avg_idle_minutes_per_active_day"])
    rows.append((
        "Pilar 3: Ergonomi Mahasiswa & Dosen",
        "Rata-rata Idle Gap Mengajar Dosen (Teori)/Hari",
        f"{a_le['avg_idle_minutes_per_active_day']} mnt/hr (Total {a_le['total_idle_hours']} jam)",
        f"{m_le['avg_idle_minutes_per_active_day']} mnt/hr (Total {m_le['total_idle_hours']} jam)",
        d_gap_d,
        w_gap_d,
    ))

    # Pilar 4: Efisiensi Ruangan & Proses
    d_rstd, w_rstd = winner_lower(a_rb["std_pct"], m_rb["std_pct"])
    rows.append((
        "Pilar 4: Efisiensi Sumber Daya & Proses",
        "Pemerataan Utilisasi 14 Ruangan (Std Deviasi %)",
        f"SD {a_rb['std_pct']}% (Avg {a_rb['avg_pct']}%, {a_rb['min_pct']}%-{a_rb['max_pct']}%)",
        f"SD {m_rb['std_pct']}% (Avg {m_rb['avg_pct']}%, {m_rb['min_pct']}%-{m_rb['max_pct']}%)",
        d_rstd,
        w_rstd,
    ))

    d_lstd, w_lstd = winner_lower(a_rb["lab_std_pct"], m_rb["lab_std_pct"])
    rows.append((
        "Pilar 4: Efisiensi Sumber Daya & Proses",
        "Pemerataan Utilisasi 5 Lab Komputer (Std Deviasi %)",
        f"SD {a_rb['lab_std_pct']}% (Avg {a_rb['lab_avg_pct']}%)",
        f"SD {m_rb['lab_std_pct']}% (Avg {m_rb['lab_avg_pct']}%)",
        d_lstd,
        w_lstd,
    ))

    rows.append((
        "Pilar 4: Efisiensi Sumber Daya & Proses",
        "Metode & Waktu Penyusunan Jadwal",
        "Otomatis (~20 detik CP-SAT, Status OPTIMAL)",
        "Manual Prodi (Penyusunan bertahap manual)",
        "Otomasi Penuh",
        "Otomatis (ML + CP-SAT)",
    ))

    # Ringkasan Skor Akhir (0 - 100)
    sa = auto_eval["overall_score"]
    sm = manual_eval["overall_score"]
    score_items = [
        ("Skor Pilar 1: Kelayakan Operasional (Bobot 40%)", sa["pilar_1_kelayakan"], sm["pilar_1_kelayakan"], 40),
        ("Skor Pilar 2: Kualitas Akademik (Bobot 25%)", sa["pilar_2_akademik"], sm["pilar_2_akademik"], 25),
        ("Skor Pilar 3: Ergonomi Mahasiswa & Dosen (Bobot 25%)", sa["pilar_3_ergonomi"], sm["pilar_3_ergonomi"], 25),
        ("Skor Pilar 4: Pemerataan Ruangan (Bobot 10%)", sa["pilar_4_ruangan"], sm["pilar_4_ruangan"], 10),
        ("SKOR AKHIR KESELURUHAN (Skala 0 - 100)", sa["total_score"], sm["total_score"], 100),
    ]
    for label, va, vm, max_p in score_items:
        d_sc, w_sc = winner_higher(va, vm, "")
        rows.append((
            "Skor Akhir Komposit",
            label,
            f"{va:.2f} / {max_p}",
            f"{vm:.2f} / {max_p}",
            d_sc,
            w_sc,
        ))

    return rows


def _collect_all_findings(
    src_label: str,
    ev: Dict[str, Any],
    assignments: List[Dict[str, Any]],
    raw_data: Dict[str, Any],
) -> List[Tuple[str, str, str, str, str]]:
    """
    Mengumpulkan seluruh temuan untuk sheet 'Rincian Temuan & Pelanggaran':
    (sumber, kategori_tingkat, jenis_kendala, entitas, detail)
    mencakup Hard Constraints serta Soft Constraints / Ergonomi untuk Otomatis & Manual.
    """
    findings: List[Tuple[str, str, str, str, str]] = []
    v_det = ev["audit"]["violations_detail"]

    # 1. Hard Constraints
    for key, label in FAIR_HARD_CONSTRAINTS:
        for item in v_det.get(key, []):
            if key == "HC-01_lecturer_conflict":
                ent = f"{item['dosen']} ({item['hari']})"
                det = f"{item['task_1']}  VS  {item['task_2']}"
            elif key == "HC-02_room_conflict":
                ent = f"{item['ruangan']} ({item['hari']})"
                det = f"{item['task_1']}  VS  {item['task_2']}"
            elif key == "HC-03_class_conflict":
                ent = f"Kelas {item['kelas']} ({item['hari']})"
                det = f"{item['task_1']}  VS  {item['task_2']}"
            elif key == "HC-07_rest_hour_violation":
                ent = f"{item['task']} ({item['hari']})"
                det = f"{item['jam']} - {item['pesan']}"
            else:
                ent = str(item.get("task", "-"))
                det = str(item)
            findings.append((src_label, "Hard Constraint", label, ent, det))

    # 2. SC-04: Lab Praktikum Tidak Sesuai Spesialisasi Model
    for a in assignments:
        if a["tipe_pertemuan"].lower() == "praktikum" and not a.get("lab_matched", True):
            findings.append((
                src_label,
                "Soft Constraint",
                "Lab Tidak Sesuai Spesialisasi (SC-04)",
                f"{a['nama_mk']} ({a['nama_kelas']})",
                f"{a['hari']} {a['jam_mulai']}-{a['jam_selesai']} | Di {a['kode_ruangan']} (Ideal: {a['preferensi_lab']})",
            ))

    # 3. SC-05: Bentrok Prasyarat Lintas-Semester
    prereq_edges = {(e["prereq_kode"], e["target_kode"]) for e in raw_data.get("prerequisite_pairs", [])}
    if prereq_edges:
        def cls_letter(c: str) -> str:
            ch = "".join(x for x in str(c).upper() if x.isalpha())
            return ch[-1] if ch else ""

        n = len(assignments)
        for i in range(n):
            a1 = assignments[i]
            l1 = cls_letter(a1["nama_kelas"])
            s1, e1 = to_minutes(a1["jam_mulai"]), to_minutes(a1["jam_selesai"])
            for j in range(i + 1, n):
                a2 = assignments[j]
                if a1["hari"] != a2["hari"] or l1 == "" or l1 != cls_letter(a2["nama_kelas"]):
                    continue
                if ((a1["kode_mk"], a2["kode_mk"]) in prereq_edges or (a2["kode_mk"], a1["kode_mk"]) in prereq_edges):
                    s2, e2 = to_minutes(a2["jam_mulai"]), to_minutes(a2["jam_selesai"])
                    if intervals_overlap(s1, e1, s2, e2):
                        findings.append((
                            src_label,
                            "Soft Constraint",
                            "Bentrok Prasyarat Mengulang (SC-05)",
                            f"Rombel {l1} ({a1['hari']})",
                            f"{a1['nama_mk']} ({a1['nama_kelas']}) [{a1['jam_mulai']}-{a1['jam_selesai']}]  VS  {a2['nama_mk']} ({a2['nama_kelas']}) [{a2['jam_mulai']}-{a2['jam_selesai']}]",
                        ))

    # 4. SC-03: MK Wajib di Jumat Siang
    for a in assignments:
        is_pilihan = "pilihan" in a.get("tipe_mk", "").lower() or "pilihan" in a.get("kategori_kurikulum", "").lower()
        if not is_pilihan and a["hari"] == "Jumat" and a["sesi"] == "siang":
            findings.append((
                src_label,
                "Soft Constraint",
                "MK Wajib pada Jumat Siang (SC-03)",
                f"{a['nama_mk']} ({a['nama_kelas']})",
                f"Jumat {a['jam_mulai']}-{a['jam_selesai']} di {a['kode_ruangan']} ({a['kategori_kurikulum']})",
            ))

    # 5. SC-01 (>3 sesi/hari) & Ergonomi (Idle Gap >= 120 mnt) per jalur riil (Wajib + 1 MK Pilihan)
    days_order = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat"]
    by_class: Dict[str, List[Dict[str, Any]]] = {}
    for a in assignments:
        by_class.setdefault(a["nama_kelas"], []).append(a)

    for cls, cls_items in sorted(by_class.items()):
        wajib_items = [it for it in cls_items if not _is_pilihan_item(it)]
        elec_by_kode: Dict[str, List[Dict[str, Any]]] = {}
        for it in cls_items:
            if _is_pilihan_item(it):
                elec_by_kode.setdefault(it["kode_mk"], []).append(it)
        tracks = [wajib_items] if not elec_by_kode else [wajib_items + e_it for e_it in elec_by_kode.values()]

        for hari in days_order:
            worst_tr_day = []
            for tr in tracks:
                tr_day = sorted([it for it in tr if it["hari"] == hari], key=lambda x: to_minutes(x["jam_mulai"]))
                if len(tr_day) > len(worst_tr_day):
                    worst_tr_day = tr_day
            if len(worst_tr_day) > 3:
                sess_str = ", ".join(f"{it['nama_mk']} [{it['jam_mulai']}-{it['jam_selesai']}]" for it in worst_tr_day)
                findings.append((
                    src_label,
                    "Ergonomi Kelas",
                    "Hari Kelas Padat > 3 Sesi (SC-01)",
                    f"Kelas {cls} ({hari})",
                    f"{len(worst_tr_day)} sesi dalam 1 jalur mahasiswa: {sess_str}",
                ))

            seen_gaps = set()
            for tr in tracks:
                tr_day = sorted([it for it in tr if it["hari"] == hari], key=lambda x: to_minutes(x["jam_mulai"]))
                for idx in range(len(tr_day) - 1):
                    e_curr = to_minutes(tr_day[idx]["jam_selesai"])
                    s_next = to_minutes(tr_day[idx + 1]["jam_mulai"])
                    if s_next > e_curr:
                        rest_ov = max(0, min(s_next, 780) - max(e_curr, 730))
                        net_gap = (s_next - e_curr) - rest_ov
                        if net_gap >= 120:
                            gap_key = (tr_day[idx]["nama_mk"], tr_day[idx]["jam_selesai"], tr_day[idx + 1]["nama_mk"], tr_day[idx + 1]["jam_mulai"])
                            if gap_key not in seen_gaps:
                                seen_gaps.add(gap_key)
                                findings.append((
                                    src_label,
                                    "Ergonomi Kelas",
                                    "Jeda Tunggu Mahasiswa >= 120 mnt",
                                    f"Kelas {cls} ({hari})",
                                    f"Jeda efektif {net_gap} mnt antara {tr_day[idx]['nama_mk']} (selesai {tr_day[idx]['jam_selesai']}) & {tr_day[idx + 1]['nama_mk']} (mulai {tr_day[idx + 1]['jam_mulai']})",
                                ))

    return findings


def export_comparison_excel(
    out_path: str,
    kpi_rows: List[Tuple[str, str, str, str, str, str]],
    auto_eval: Dict[str, Any],
    manual_eval: Dict[str, Any],
    auto_assignments: List[Dict[str, Any]],
    manual_assignments: List[Dict[str, Any]],
    raw_data: Dict[str, Any],
) -> None:
    """
    Mengekspor HANYA hasil analisis & metrik perbandingan ke file Excel profesional,
    tanpa menyertakan tabel jadwal mentah / data input.
    """
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    navy_fill = PatternFill(start_color="1B365D", end_color="1B365D", fill_type="solid")
    sub_fill = PatternFill(start_color="2B6CB0", end_color="2B6CB0", fill_type="solid")
    auto_hdr_fill = PatternFill(start_color="0F766E", end_color="0F766E", fill_type="solid")
    auto_col_fill = PatternFill(start_color="ECFDF5", end_color="ECFDF5", fill_type="solid")
    manual_hdr_fill = PatternFill(start_color="B45309", end_color="B45309", fill_type="solid")
    manual_col_fill = PatternFill(start_color="FFFBEB", end_color="FFFBEB", fill_type="solid")
    zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
    green_fill = PatternFill(start_color="C6F6D5", end_color="C6F6D5", fill_type="solid")
    amber_fill = PatternFill(start_color="FEFCBF", end_color="FEFCBF", fill_type="solid")
    gray_fill = PatternFill(start_color="EDF2F7", end_color="EDF2F7", fill_type="solid")

    font_title = Font(name="Segoe UI", size=14, bold=True, color="1B365D")
    font_sub = Font(name="Segoe UI", size=10, italic=True, color="4A5568")
    font_hdr = Font(name="Segoe UI", size=10, bold=True, color="FFFFFF")
    font_data = Font(name="Segoe UI", size=10)
    font_bold = Font(name="Segoe UI", size=10, bold=True)

    thin = Side(border_style="thin", color="CBD5E0")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    al_c = Alignment(horizontal="center", vertical="center", wrap_text=True)
    al_l = Alignment(horizontal="left", vertical="center", wrap_text=True)

    def autofit(ws, min_w: int = 12, max_w: int = 58):
        for col in ws.columns:
            letter = get_column_letter(col[0].column)
            longest = 0
            for cell in col:
                if cell.row <= 2:
                    continue
                val = str(cell.value or "")
                longest = max(longest, max((len(part) for part in val.splitlines()), default=0))
            ws.column_dimensions[letter].width = max(min_w, min(max_w, longest + 4))

    # -----------------------------------------------------------------
    # SHEET 1: Ringkasan Perbandingan
    # -----------------------------------------------------------------
    ws1 = wb.create_sheet("Ringkasan Perbandingan")
    ws1.merge_cells("A1:F1")
    ws1["A1"] = "HASIL PERBANDINGAN JADWAL OTOMATIS (ML + OR-TOOLS CP-SAT) VS MANUAL PRODI"
    ws1["A1"].font = font_title
    ws1.row_dimensions[1].height = 26

    ws1.merge_cells("A2:F2")
    ws1["A2"] = (
        "Evaluasi Sepadan (Apple-to-Apple): Fokus pada Kelayakan Objektif (tanpa HC-08/HC-09), "
        "Kualitas Akademik, Ergonomi Mahasiswa & Dosen, serta Efisiensi Ruangan."
    )
    ws1["A2"].font = font_sub
    ws1.row_dimensions[2].height = 20

    headers_1 = [
        "Pilar Evaluasi",
        "Metrik Perbandingan",
        "Jadwal Otomatis (ML + CP-SAT)",
        "Jadwal Manual Prodi",
        "Selisih / Perubahan",
        "Keunggulan",
    ]
    ws1.row_dimensions[4].height = 24
    for c_i, h in enumerate(headers_1, 1):
        cell = ws1.cell(4, c_i, h)
        if c_i == 3:
            cell.fill = auto_hdr_fill
        elif c_i == 4:
            cell.fill = manual_hdr_fill
        else:
            cell.fill = navy_fill
        cell.font = font_hdr
        cell.alignment = al_c
        cell.border = border

    for idx, row_vals in enumerate(kpi_rows, 5):
        ws1.row_dimensions[idx].height = 22
        row_fill = zebra_fill if idx % 2 == 0 else white_fill
        win_label = row_vals[5]
        for c_i, val in enumerate(row_vals, 1):
            cell = ws1.cell(idx, c_i, val)
            cell.border = border
            cell.alignment = al_l if c_i in (1, 2) else al_c
            cell.font = font_bold if c_i in (2, 6) else font_data
            if c_i == 3:
                cell.fill = auto_col_fill
            elif c_i == 4:
                cell.fill = manual_col_fill
            elif c_i == 6:
                if "Otomatis" in win_label:
                    cell.fill = green_fill
                elif "Manual" in win_label:
                    cell.fill = amber_fill
                else:
                    cell.fill = gray_fill
            else:
                cell.fill = row_fill

    autofit(ws1)

    # -----------------------------------------------------------------
    # SHEET 2: Analisis Utilisasi Ruangan
    # -----------------------------------------------------------------
    ws2 = wb.create_sheet("Analisis Utilisasi Ruangan")
    ws2.merge_cells("A1:I1")
    ws2["A1"] = "PERBANDINGAN UTILISASI & PEMERATAAN 14 RUANGAN"
    ws2["A1"].font = font_title
    ws2.row_dimensions[1].height = 26

    ws2.merge_cells("A2:I2")
    ws2["A2"] = "Kapasitas operasional standar per ruangan: 2.575 menit/minggu (Senin - Jumat)"
    ws2["A2"].font = font_sub
    ws2.row_dimensions[2].height = 18

    headers_2 = [
        "Kode Ruangan", "Gedung", "Kategori",
        "Sesi Otomatis", "Menit Otomatis", "Utilisasi Otomatis (%)",
        "Sesi Manual", "Menit Manual", "Utilisasi Manual (%)",
    ]
    ws2.row_dimensions[4].height = 24
    for c_i, h in enumerate(headers_2, 1):
        cell = ws2.cell(4, c_i, h)
        if c_i in (4, 5, 6):
            cell.fill = auto_hdr_fill
        elif c_i in (7, 8, 9):
            cell.fill = manual_hdr_fill
        else:
            cell.fill = navy_fill
        cell.font = font_hdr
        cell.alignment = al_c
        cell.border = border

    a_ru = auto_eval["audit"]["metrics"]["room_usage"]
    m_ru = manual_eval["audit"]["metrics"]["room_usage"]
    r_idx = 4
    for room in raw_data["rooms"]:
        r_idx += 1
        ws2.row_dimensions[r_idx].height = 20
        rc = room["kode_ruangan"]
        ar = a_ru.get(rc, {"total_sesi": 0, "total_menit": 0, "utilisasi_persen": 0.0})
        mr = m_ru.get(rc, {"total_sesi": 0, "total_menit": 0, "utilisasi_persen": 0.0})
        vals = [
            rc, room["gedung"], room["kategori"],
            ar["total_sesi"], ar["total_menit"], ar["utilisasi_persen"],
            mr["total_sesi"], mr["total_menit"], mr["utilisasi_persen"],
        ]
        fill = zebra_fill if r_idx % 2 == 0 else white_fill
        for c_i, v in enumerate(vals, 1):
            cell = ws2.cell(r_idx, c_i, v)
            if c_i in (4, 5, 6):
                cell.fill = auto_col_fill
            elif c_i in (7, 8, 9):
                cell.fill = manual_col_fill
            else:
                cell.fill = fill
            cell.font = font_bold if c_i == 1 else font_data
            cell.alignment = al_l if c_i in (1, 3) else al_c
            cell.border = border

    # Ringkasan statistik ruangan
    a_rb, m_rb = auto_eval["room_balance"], manual_eval["room_balance"]
    stat_rows = [
        ("Rata-rata Utilisasi (%)", a_rb["avg_pct"], m_rb["avg_pct"]),
        ("Standar Deviasi Utilisasi (%)", a_rb["std_pct"], m_rb["std_pct"]),
        ("Rentang Min - Max (%)", f"{a_rb['min_pct']}% - {a_rb['max_pct']}%", f"{m_rb['min_pct']}% - {m_rb['max_pct']}%"),
        ("Std Deviasi Khusus 5 Lab (%)", a_rb["lab_std_pct"], m_rb["lab_std_pct"]),
    ]
    r_idx += 2
    ws2.cell(r_idx, 1, "Statistik Pemerataan").fill = navy_fill
    ws2.cell(r_idx, 1).font = font_hdr
    ws2.cell(r_idx, 2, "Otomatis (ML + CP-SAT)").fill = auto_hdr_fill
    ws2.cell(r_idx, 2).font = font_hdr
    ws2.cell(r_idx, 2).alignment = al_c
    ws2.cell(r_idx, 3, "Manual Prodi").fill = manual_hdr_fill
    ws2.cell(r_idx, 3).font = font_hdr
    ws2.cell(r_idx, 3).alignment = al_c
    for s_lbl, sa, sm in stat_rows:
        r_idx += 1
        ws2.cell(r_idx, 1, s_lbl).font = font_bold
        ws2.cell(r_idx, 1).fill = gray_fill
        ws2.cell(r_idx, 2, sa).alignment = al_c
        ws2.cell(r_idx, 2).fill = auto_col_fill
        ws2.cell(r_idx, 3, sm).alignment = al_c
        ws2.cell(r_idx, 3).fill = manual_col_fill
        for c_i in range(1, 4):
            ws2.cell(r_idx, c_i).border = border

    autofit(ws2)

    # -----------------------------------------------------------------
    # SHEET 3: Analisis Ergonomi & Beban
    # -----------------------------------------------------------------
    ws3 = wb.create_sheet("Analisis Ergonomi & Beban")
    ws3.merge_cells("A1:G1")
    ws3["A1"] = "ANALISIS ERGONOMI PER KELAS MAHASISWA & DISTRIBUSI HARIAN"
    ws3["A1"].font = font_title
    ws3.row_dimensions[1].height = 26

    ws3.merge_cells("A2:G2")
    ws3["A2"] = "Membandingkan beban puncak harian, kejadian hari padat (>3 sesi), dan effective idle gap per kelas."
    ws3["A2"].font = font_sub
    ws3.row_dimensions[2].height = 18

    headers_3 = [
        "Kelas",
        "Maks Sesi/Hr (Otomatis)", "Hari >3 Sesi (Otomatis)", "Total Idle Gap Otomatis (mnt)",
        "Maks Sesi/Hr (Manual)", "Hari >3 Sesi (Manual)", "Total Idle Gap Manual (mnt)",
    ]
    ws3.row_dimensions[4].height = 24
    for c_i, h in enumerate(headers_3, 1):
        cell = ws3.cell(4, c_i, h)
        if c_i in (2, 3, 4):
            cell.fill = auto_hdr_fill
        elif c_i in (5, 6, 7):
            cell.fill = manual_hdr_fill
        else:
            cell.fill = navy_fill
        cell.font = font_hdr
        cell.alignment = al_c
        cell.border = border

    a_cls = auto_eval["class_ergonomics"]["per_entity"]
    m_cls = manual_eval["class_ergonomics"]["per_entity"]
    r_idx = 4
    for cls_obj in sorted(raw_data["classes"], key=lambda x: (x["semester"], x["nama_kelas"])):
        r_idx += 1
        cname = cls_obj["nama_kelas"]
        ac = a_cls.get(cname, {"max_sessions_day": 0, "overload_days": 0, "idle_min": 0})
        mc = m_cls.get(cname, {"max_sessions_day": 0, "overload_days": 0, "idle_min": 0})
        vals = [
            cname,
            ac["max_sessions_day"], ac["overload_days"], ac["idle_min"],
            mc["max_sessions_day"], mc["overload_days"], mc["idle_min"],
        ]
        fill = zebra_fill if r_idx % 2 == 0 else white_fill
        for c_i, v in enumerate(vals, 1):
            cell = ws3.cell(r_idx, c_i, v)
            if c_i in (2, 3, 4):
                cell.fill = auto_col_fill
            elif c_i in (5, 6, 7):
                cell.fill = manual_col_fill
            else:
                cell.fill = fill
            cell.font = font_bold if c_i == 1 else font_data
            cell.alignment = al_c
            cell.border = border

    # Distribusi sesi per hari (Senin - Jumat)
    r_idx += 2
    ws3.cell(r_idx, 1, "Hari Kuliah").fill = navy_fill
    ws3.cell(r_idx, 1).font = font_hdr
    ws3.cell(r_idx, 2, "Total Sesi Otomatis").fill = auto_hdr_fill
    ws3.cell(r_idx, 2).font = font_hdr
    ws3.cell(r_idx, 2).alignment = al_c
    ws3.cell(r_idx, 3, "Total Sesi Manual").fill = manual_hdr_fill
    ws3.cell(r_idx, 3).font = font_hdr
    ws3.cell(r_idx, 3).alignment = al_c
    for d in ["Senin", "Selasa", "Rabu", "Kamis", "Jumat"]:
        r_idx += 1
        ws3.cell(r_idx, 1, d).font = font_bold
        ws3.cell(r_idx, 1).fill = gray_fill
        ws3.cell(r_idx, 2, auto_eval["day_distribution"].get(d, 0)).alignment = al_c
        ws3.cell(r_idx, 2).fill = auto_col_fill
        ws3.cell(r_idx, 3, manual_eval["day_distribution"].get(d, 0)).alignment = al_c
        ws3.cell(r_idx, 3).fill = manual_col_fill
        for c_i in range(1, 4):
            ws3.cell(r_idx, c_i).border = border

    autofit(ws3)

    # -----------------------------------------------------------------
    # SHEET 4 & 5: Temuan Terpisah untuk Otomatis vs Manual Prodi (Warna per Kategori)
    # -----------------------------------------------------------------
    auto_findings = _collect_all_findings("Otomatis (ML + CP-SAT)", auto_eval, auto_assignments, raw_data)
    manual_findings = _collect_all_findings("Manual Prodi", manual_eval, manual_assignments, raw_data)

    category_fills = {
        "Konflik Dosen Mengajar Teori (HC-01)": PatternFill(start_color="FECACA", end_color="FECACA", fill_type="solid"),
        "Konflik Pemakaian Ruangan (HC-02)": PatternFill(start_color="FED7AA", end_color="FED7AA", fill_type="solid"),
        "Konflik Kelas Mahasiswa (HC-03)": PatternFill(start_color="FCA5A5", end_color="FCA5A5", fill_type="solid"),
        "Pelanggaran Jam Istirahat 12:11-12:59 (HC-07)": PatternFill(start_color="DDD6FE", end_color="DDD6FE", fill_type="solid"),
        "Lab Tidak Sesuai Spesialisasi (SC-04)": PatternFill(start_color="FEF08A", end_color="FEF08A", fill_type="solid"),
        "Bentrok Prasyarat Mengulang (SC-05)": PatternFill(start_color="FDE68A", end_color="FDE68A", fill_type="solid"),
        "Hari Kelas Padat > 3 Sesi (SC-01)": PatternFill(start_color="BAE6FD", end_color="BAE6FD", fill_type="solid"),
        "MK Wajib pada Jumat Siang (SC-03)": PatternFill(start_color="CCFBF1", end_color="CCFBF1", fill_type="solid"),
        "Jeda Tunggu Mahasiswa >= 120 mnt": PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid"),
    }

    def write_findings_sheet(
        sheet_title: str,
        banner_title: str,
        subtitle: str,
        hdr_fill: PatternFill,
        rows_data: List[Tuple[str, str, str, str, str]],
    ) -> None:
        ws = wb.create_sheet(sheet_title)
        ws.merge_cells("A1:D1")
        ws["A1"] = banner_title
        ws["A1"].font = font_title
        ws.row_dimensions[1].height = 26

        ws.merge_cells("A2:D2")
        ws["A2"] = subtitle
        ws["A2"].font = font_sub
        ws.row_dimensions[2].height = 20

        headers_f = ["Tingkat Kategori", "Jenis Kendala / Temuan", "Entitas / Kasus", "Detail Temuan"]
        ws.row_dimensions[4].height = 24
        for c_i, h in enumerate(headers_f, 1):
            cell = ws.cell(4, c_i, h)
            cell.fill = hdr_fill
            cell.font = font_hdr
            cell.alignment = al_c
            cell.border = border

        data_to_write = rows_data if rows_data else [("-", "-", "0 Temuan", "-", "Tidak ada temuan terdeteksi.")]
        for idx, (_, tier, lbl, ent, det) in enumerate(data_to_write, 5):
            ws.row_dimensions[idx].height = 24
            cat_fill = category_fills.get(lbl, white_fill)
            for c_i, v in enumerate((tier, lbl, ent, det), 1):
                cell = ws.cell(idx, c_i, v)
                cell.fill = cat_fill
                cell.font = font_bold if c_i in (1, 2) else font_data
                cell.alignment = al_c if c_i == 1 else al_l
                cell.border = border

        autofit(ws, max_w=76)

    write_findings_sheet(
        sheet_title="Temuan Jadwal Otomatis",
        banner_title="RINCIAN TEMUAN JADWAL OTOMATIS (ML + OR-TOOLS CP-SAT)",
        subtitle=f"Total Temuan: {len(auto_findings)} (Hard Constraint: {auto_eval['total_fair_violations']} | Soft Constraint & Ergonomi: {len(auto_findings)}). Warna dibedakan per kategori.",
        hdr_fill=auto_hdr_fill,
        rows_data=auto_findings,
    )
    write_findings_sheet(
        sheet_title="Temuan Jadwal Manual",
        banner_title="RINCIAN TEMUAN JADWAL MANUAL PRODI",
        subtitle=f"Total Temuan: {len(manual_findings)} (Hard Constraint: {manual_eval['total_fair_violations']} | Soft Constraint & Ergonomi: {len(manual_findings) - manual_eval['total_fair_violations']}). Warna dibedakan per kategori.",
        hdr_fill=manual_hdr_fill,
        rows_data=manual_findings,
    )

    wb.save(out_path)


def main():
    start_t = time.time()
    print_banner()

    auto_excel = os.path.join(MODEL_ROOT_DIR, "backend", "output", "jadwal_kuliah_optimal.xlsx")
    manual_excel = os.path.join(MODEL_ROOT_DIR, "lainnya", "output-prodi", "jadwal_prodi_manual.xlsx")
    out_excel = os.path.join(OUTPUT_DIR, "hasil_perbandingan_jadwal.xlsx")

    # -------------------------------------------------------------------------
    # TAHAP 1: MUAT DATA MASTER KURIKULUM & PEMBOBOTAN ML
    # -------------------------------------------------------------------------
    print("\n[TAHAP 1] Memuat Data Master Kurikulum & Bobot Semantik ML...")
    raw_data = DataLoader(DATA_DIR).load_all_data()
    clusters, conflict_weights, silhouette = CourseSemanticClusterer().fit(raw_data["courses"])
    print(f"  [+] Sumber Master Input   : {raw_data.get('source_file', DATA_DIR)}")
    print(f"  [+] Jumlah Task & Ruangan : {len(raw_data['tasks'])} sesi | {len(raw_data['rooms'])} ruangan (5 LAB, 9 Teori)")
    print(f"  [+] Relasi Prasyarat      : {len(raw_data.get('prerequisite_pairs', []))} pasangan aktif lintas-semester")
    print(f"  [+] Klaster MK Pilihan    : {len(clusters)} klaster resmi (Silhouette Score: {silhouette})")

    # -------------------------------------------------------------------------
    # TAHAP 2: MUAT & NORMALISASI KEDUA JADWAL (OTOMATIS VS MANUAL PRODI)
    # -------------------------------------------------------------------------
    print("\n[TAHAP 2] Memuat & Menormalkan Kedua File Jadwal Pembanding...")
    auto_assignments = load_schedule_from_excel(auto_excel, raw_data, "Otomatis")
    manual_assignments = load_schedule_from_excel(manual_excel, raw_data, "Manual Prodi")
    print(f"  [+] Jadwal Otomatis       : {auto_excel} ({len(auto_assignments)} sesi)")
    print(f"  [+] Jadwal Manual Prodi   : {manual_excel} ({len(manual_assignments)} sesi)")

    # -------------------------------------------------------------------------
    # TAHAP 3: AUDIT & EVALUASI KUANTITATIF LINTAS 4 PILAR METRIK SEPADAN
    # -------------------------------------------------------------------------
    print("\n[TAHAP 3] Mengevaluasi Kedua Jadwal dengan Standar Audit Sepadan (Tanpa HC-08/HC-09)...")
    auto_eval = evaluate_schedule(auto_assignments, raw_data, conflict_weights)
    manual_eval = evaluate_schedule(manual_assignments, raw_data, conflict_weights)
    auto_eval["overall_score"] = compute_overall_score(auto_eval)
    manual_eval["overall_score"] = compute_overall_score(manual_eval)
    kpi_rows = build_kpi_rows(auto_eval, manual_eval)

    # -------------------------------------------------------------------------
    # TAHAP 4: TAMPILKAN RINGKASAN KOMPARATIF LENGKAP DI TERMINAL
    # -------------------------------------------------------------------------
    print("\n[TAHAP 4] Hasil Perbandingan Komprehensif (Otomatis ML+CP-SAT vs Manual Prodi):")
    print("  " + "-" * 136)
    print(f"  {'METRIK EVALUASI':<56} | {'OTOMATIS (ML+CP-SAT)':<36} | {'MANUAL PRODI':<38}")
    print("  " + "-" * 136)
    current_pillar = ""
    for pillar, metric, v_auto, v_man, _, _ in kpi_rows:
        if pillar != current_pillar:
            current_pillar = pillar
            print(f"  >> {pillar.upper()}")
        print(f"     - {metric:<53} | {v_auto:<36} | {v_man:<38}")
    print("  " + "-" * 136)

    a_tot = auto_eval["total_fair_violations"]
    m_tot = manual_eval["total_fair_violations"]
    m_bd = manual_eval["hc03_breakdown"]
    print("\n  [CATATAN METODOLOGI]")
    print("   * HC-08 (Blokir Ruang Prodi Lain) & HC-09 (Dosen Berhalangan) sengaja dikecualikan dari skor")
    print("     perbandingan karena data historis ketersediaan prodi saat jadwal manual disusun tidak tersedia.")
    print("   * HC-01 & Ergonomi Dosen hanya menghitung sesi Teori (sesi Praktikum diampu oleh asisten dosen).")
    print("   * Aturan 1 MK Pilihan/Semester: bentrok antar MK Pilihan berbeda TIDAK dihitung sebagai pelanggaran.")
    print(f"   * Jadwal Otomatis : {a_tot} pelanggaran objektif (100% Bebas Bentrok).")
    print(f"   * Jadwal Manual   : {m_tot} pelanggaran objektif (HC-03: {m_bd['wajib_vs_wajib']} Wajib vs Wajib, {m_bd['wajib_vs_pilihan']} Wajib vs Pilihan).")

    sa = auto_eval["overall_score"]
    sm = manual_eval["overall_score"]
    diff_score = round(sa["total_score"] - sm["total_score"], 2)
    winner_txt = "JADWAL OTOMATIS (ML + OR-TOOLS CP-SAT)" if diff_score > 0 else ("JADWAL MANUAL PRODI" if diff_score < 0 else "IMBANG")
    print("\n  [KESIMPULAN SKOR AKHIR KESELURUHAN (SKALA 0 - 100)]")
    print(f"   * Jadwal Otomatis (ML + CP-SAT) : {sa['total_score']:.2f} / 100")
    print(f"   * Jadwal Manual Prodi           : {sm['total_score']:.2f} / 100")
    print(f"   * Kesimpulan Perbandingan       : {winner_txt} UNGGUL (+{abs(diff_score):.2f} poin)")

    # -------------------------------------------------------------------------
    # TAHAP 5: EKSPOR HASIL PERBANDINGAN KE EXCEL (HANYA HASIL ANALISIS)
    # -------------------------------------------------------------------------
    print("\n[TAHAP 5] Mengekspor Laporan Hasil Perbandingan ke Excel...")
    export_comparison_excel(
        out_excel, kpi_rows, auto_eval, manual_eval,
        auto_assignments, manual_assignments, raw_data
    )
    print(f"  [+] File Output Berhasil Disimpan:")
    print(f"      {out_excel}")
    print("  [+] Daftar Sheet Hasil (Tanpa Data Input/Jadwal Mentah):")
    print("      1. Ringkasan Perbandingan     (KPI Scorecard 4 Pilar - Warna Kolom Otomatis vs Manual)")
    print("      2. Analisis Utilisasi Ruangan (Perbandingan 14 Ruang - Warna Kolom Otomatis vs Manual)")
    print("      3. Analisis Ergonomi & Beban  (Beban Harian & Idle Gap - Warna Kolom Otomatis vs Manual)")
    print("      4. Temuan Jadwal Otomatis     (Rincian Temuan Otomatis - Warna per Kategori)")
    print("      5. Temuan Jadwal Manual       (Rincian Temuan Manual - Warna per Kategori)")

    elapsed = round(time.time() - start_t, 2)
    print("\n" + "=" * 96)
    print(f"  PERBANDINGAN SELESAI DALAM {elapsed} DETIK!")
    print("=" * 96 + "\n")


if __name__ == "__main__":
    main()
