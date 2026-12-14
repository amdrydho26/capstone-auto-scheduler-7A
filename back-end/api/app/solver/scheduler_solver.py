from collections import defaultdict
from typing import List, Dict, Tuple, Any, Optional
import time
from ortools.sat.python import cp_model


def room_is_lab(room):
    category = room['kategori'].upper()
    return 'PRAKTIKUM' in category or 'LAB' in category or 'LAB' in room['kode_ruangan'].upper()


class CP_SATScheduler:
    """
    Core Optimization Engine using Google OR-Tools CP-SAT Solver.
    Menerapkan:
    - Hard Constraints: HC-01 s/d HC-08
    - Soft Constraints: SC-01 s/d SC-04
    - ML Lapis 1: Conflict Weight Matrix di Soft Constraint SC-08
    - ML Lapis 2: Warm-Start Hints via model.AddHint()
    """

    def __init__(self, time_limit_seconds: int = 300, num_workers: int = 8):
        self.time_limit_seconds = time_limit_seconds
        self.num_workers = num_workers

    def solve(
        self,
        tasks: List[Dict[str, Any]],
        rooms: List[Dict[str, Any]],
        timeslots: List[Dict[str, Any]],
        lecturers: List[Dict[str, Any]],
        classes: List[Dict[str, Any]],
        room_blocks: List[Dict[str, Any]],
        lecturer_preferences: List[Dict[str, Any]],
        ml_conflict_weights: Optional[Dict[Tuple[int, int], float]] = None,
        warmstart_hints: Optional[List[Dict[str, Any]]] = None,
        on_progress=None,
    ) -> Dict[str, Any]:
        """
        Main solve routine.
        """
        start_time = time.time()
        model = cp_model.CpModel()

        # Lookup maps
        room_map = {r["id"]: r for r in rooms}
        slot_map = {s["id"]: s for s in timeslots}
        class_map = {c["id"]: c for c in classes}

        # Set of blocked (room_id, timeslot_id)
        blocked_pairs = set()
        for b in room_blocks:
            blocked_pairs.add((b["room_id"], b["timeslot_id"]))

        # Lecturer preferences map: (lecturer_id, timeslot_id) -> "unavailable" / "preferred"
        pref_map = {}
        for lp in lecturer_preferences:
            pref_map[(lp["lecturer_id"], lp["timeslot_id"])] = lp["tipe"]

        # -------------------------------------------------------------
        # 1. Decision Variables Creation with Domain Pruning (HC-04, HC-05, HC-06)
        # -------------------------------------------------------------
        # x[t_idx, s_id, r_id] = 1 if task t is assigned to timeslot s and room r
        x = {}
        task_valid_options = {}

        for t_idx, task in enumerate(tasks):
            task_valid_options[t_idx] = []
            sks = task["total_sks"]
            is_lab = task.get("is_lab", False)
            c_info = class_map.get(task["class_id"], {})
            student_count = c_info.get("jumlah_mahasiswa", 35)

            for s_id, slot in slot_map.items():
                # Satu SKS praktikum menggunakan blok 100 menit seperti solver Excel.
                if slot["sks"] != (2 if is_lab and sks == 1 else sks):
                    continue
                if pref_map.get((task['lecturer_id'], s_id)) == 'unavailable':
                    continue

                for r_id, room in room_map.items():
                    # HC-02: Check manual room blocks by other study programs
                    if (r_id, s_id) in blocked_pairs:
                        continue

                    # HC-04: Room capacity check
                    if room["kapasitas"] < student_count:
                        continue

                    # HC-05: Kesesuaian Ruangan
                    if is_lab != room_is_lab(room):
                        continue

                    var_name = f"x_t{t_idx}_s{s_id}_r{r_id}"
                    var = model.NewBoolVar(var_name)
                    x[(t_idx, s_id, r_id)] = var
                    task_valid_options[t_idx].append((s_id, r_id))

        # Check for immediate infeasibility before solving
        for t_idx, task in enumerate(tasks):
            if not task_valid_options[t_idx]:
                return {
                    "status": "INFEASIBLE",
                    "solve_time_seconds": round(time.time() - start_time, 2),
                    "items": [],
                    "message": f"Infeasible: Tidak ada slot/ruang yang valid untuk MK ID {task['course_id']} kelas {task['class_id']}",
                }

        # -------------------------------------------------------------
        # 2. Hard Constraints (HC)
        # -------------------------------------------------------------

        # Setiap task harus dijadwalkan tepat 1 kali
        for t_idx in range(len(tasks)):
            model.AddExactlyOne(x[(t_idx, s_id, r_id)] for (s_id, r_id) in task_valid_options[t_idx])

        # HC-01/02/03: Count simultaneous use at every slot start, including across SKS durations.
        starts = {(slot['hari'], slot['jam_mulai'][:5]) for slot in timeslots}
        points = {s_id: [(day, start) for day, start in starts if day == slot['hari']
                         and slot['jam_mulai'][:5] <= start < slot['jam_selesai'][:5]]
                  for s_id, slot in slot_map.items()}
        usage = defaultdict(list)
        for (t_idx, s_id, r_id), var in x.items():
            task = tasks[t_idx]
            for point in points[s_id]:
                usage['dosen', task['lecturer_id'], point].append(var)
                usage['ruang', r_id, point].append(var)
                usage['kelas', task['class_id'], point].append(var)
        for simultaneous in usage.values():
            if len(simultaneous) > 1:
                model.AddAtMostOne(simultaneous)

        # -------------------------------------------------------------
        # 3. Soft Constraints & Objective Function
        # -------------------------------------------------------------
        objective_penalties = []

        # SC-01: Preferensi Dosen
        for (t_idx, s_id, r_id), var in x.items():
            l_id = tasks[t_idx]["lecturer_id"]
            pref = pref_map.get((l_id, s_id))
            if pref == "preferred":
                objective_penalties.append(var * -20)

        # SC-08 (ML Lapis 1): Minimasi bentrok MK pilihan berdasarkan Conflict Weight Matrix
        if ml_conflict_weights:
            # Cari pasangan task yang merupakan mata kuliah pilihan berbeda
            elective_tasks = [
                (t_idx, t) for t_idx, t in enumerate(tasks) if t.get("tipe") == "pilihan"
            ]

            for i in range(len(elective_tasks)):
                t_idx1, t1 = elective_tasks[i]
                for j in range(i + 1, len(elective_tasks)):
                    t_idx2, t2 = elective_tasks[j]

                    c_id1 = t1["course_id"]
                    c_id2 = t2["course_id"]
                    if c_id1 == c_id2:
                        continue

                    pair_key = (min(c_id1, c_id2), max(c_id1, c_id2))
                    weight = ml_conflict_weights.get(pair_key, 0.0)

                    if weight > 0.3:
                        # Skalakan bobot ML (0.3 - 1.0) menjadi penalti integer (30 - 150)
                        penalty_val = int(weight * 150)

                        for s_id in slot_map.keys():
                            vars1 = [x[(t_idx1, s_id, r)] for (s, r) in task_valid_options[t_idx1] if s == s_id]
                            vars2 = [x[(t_idx2, s_id, r)] for (s, r) in task_valid_options[t_idx2] if s == s_id]

                            if vars1 and vars2:
                                # clash_bool = 1 jika kedua MK aktif di slot s_id yang sama
                                clash_var = model.NewBoolVar(f"clash_ml_{t_idx1}_{t_idx2}_s{s_id}")
                                model.Add(sum(vars1) + sum(vars2) <= 1 + clash_var)
                                objective_penalties.append(clash_var * penalty_val)

        # Set objective
        if objective_penalties:
            model.Minimize(sum(objective_penalties))

        # -------------------------------------------------------------
        # 4. ML Lapis 2: Warm-Start Hints
        # -------------------------------------------------------------
        if warmstart_hints:
            hint_count = 0
            hinted = set()
            for hint in warmstart_hints:
                c_id = hint.get("course_id")
                cl_id = hint.get("class_id")
                s_id = hint.get("suggested_slot_id")
                r_id = hint.get("suggested_room_id")

                for t_idx, task in enumerate(tasks):
                    if task["course_id"] == c_id and task["class_id"] == cl_id:
                        index = (t_idx, s_id, r_id)
                        if index in x and t_idx not in hinted:
                            model.AddHint(x[index], 1)
                            hinted.add(t_idx)
                            hint_count += 1
            # print(f"Loaded {hint_count} warm-start hints into CP-SAT")

        # -------------------------------------------------------------
        # 5. Solver Execution
        # -------------------------------------------------------------
        solver = cp_model.CpSolver()
        solver.parameters.max_time_in_seconds = float(self.time_limit_seconds)
        solver.parameters.num_workers = self.num_workers
        if on_progress:
            solver.parameters.log_search_progress = True
            solver.parameters.log_to_stdout = False
            solver.log_callback = lambda line: on_progress("log", message=line)
            on_progress("search_start")

        status = solver.Solve(model)
        solve_duration = solver.WallTime()

        status_str = solver.StatusName(status)

        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            results = []
            for (t_idx, s_id, r_id), var in x.items():
                if solver.Value(var) == 1:
                    task = tasks[t_idx]
                    results.append({
                        "course_id": task["course_id"],
                        "class_id": task["class_id"],
                        "lecturer_id": task["lecturer_id"],
                        "room_id": r_id,
                        "timeslot_id": s_id,
                        "tipe_pertemuan": "Praktikum" if task.get("is_lab") else "Teori",
                    })

            return {
                "status": status_str,
                "solve_time_seconds": solve_duration,
                "objective_value": solver.ObjectiveValue() if objective_penalties else 0,
                "items": results,
                "message": f"Jadwal berhasil dibuat ({status_str}) dalam {solve_duration}s."
            }
        else:
            return {
                "status": status_str,
                "solve_time_seconds": solve_duration,
                "items": [],
                "message": f"Solver gagal menemukan solusi ({status_str}). Periksa kembali apakah ada konflik constraint.",
            }
