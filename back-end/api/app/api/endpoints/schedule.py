import asyncio
import json
import logging
from queue import Empty, SimpleQueue
from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.core.database import get_db, SessionLocal
from app.models.entities import (
    Course,
    AcademicClass,
    Lecturer,
    Room,
    TimeSlot,
    RoomBlock,
    LecturerPreference,
    CourseLecturerAssignment,
    ScheduleBatch,
    ScheduleItem,
)
from app.schemas.schemas import (
    ScheduleBatchCreate,
    ScheduleBatchResponse,
    ScheduleItemResponse,
    ScheduleItemUpdate,
    TeachingSelection,
)
from app.ml.semantic_clustering import CourseSemanticClusterer
from app.ml.pattern_learner import HistoricalPatternLearner
from app.solver.scheduler_solver import CP_SATScheduler, room_is_lab
from app.services.exporter import export_schedule_to_excel, export_schedule_to_pdf
from app.services.prodi_workspace import get_prodi_reference
from app.services.workspaces import catalog_query, require_open_workspace

router = APIRouter(prefix="/schedules", tags=["Schedules"])


@router.get("/batches", response_model=List[ScheduleBatchResponse])
def get_batches(db: Session = Depends(get_db)):
    return db.query(ScheduleBatch).order_by(ScheduleBatch.id.desc()).all()


@router.get("/batches/{batch_id}", response_model=ScheduleBatchResponse)
def get_batch_detail(batch_id: int, db: Session = Depends(get_db)):
    batch = db.query(ScheduleBatch).filter(ScheduleBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    return batch


@router.get("/assignment-catalog", response_model=List[TeachingSelection])
def get_assignment_catalog(db: Session = Depends(get_db)):
    courses = dict(db.query(Course.id, Course.semester).filter(Course.workspace_id.is_(None)).all())
    classes = dict(db.query(AcademicClass.id, AcademicClass.semester).all())
    lecturers = {row.id for row in db.query(Lecturer.id).filter(Lecturer.workspace_id.is_(None))}
    reference = get_prodi_reference(db)
    official = reference['snapshot']['assignments_input'] if reference else []
    covered_periods = {'Ganjil': {1}, 'Genap': {0}}.get(reference['type'], set()) if reference else set()
    rows = official + [row for row in legacy_assignment_rows(db)
                       if row['course_id'] in courses and courses[row['course_id']] % 2 not in covered_periods]
    assignments = {}
    for row in rows:
        course_id, class_id = row['course_id'], row['class_id']
        if course_id in courses and courses[course_id] == classes.get(class_id) and row['lecturer_id'] in lecturers:
            assignments.setdefault((course_id, class_id), row)
    return list(assignments.values())


def legacy_assignment_rows(db):
    rows = db.query(CourseLecturerAssignment).order_by(CourseLecturerAssignment.id).all()
    return [
        {"course_id": row.course_id, "class_id": int(class_id), "lecturer_id": row.lecturer_id}
        for row in rows
        for class_id in (row.target_class_ids or "").split(",")
        if class_id.strip().isdigit()
    ]


def slot_overlaps_rule(slot, rule):
    return (slot.hari.strip().lower() == rule.hari.strip().lower()
            and slot.jam_mulai[:5] < rule.jam_selesai[:5]
            and rule.jam_mulai[:5] < slot.jam_selesai[:5])


def session_credits(item):
    if item.tipe_pertemuan == "Praktikum":
        return item.course.sks_praktikum
    if item.tipe_pertemuan == "Teori":
        return item.course.sks_teori
    return item.course.total_sks


@router.post("/generate", response_model=ScheduleBatchResponse)
def generate_schedule(payload: ScheduleBatchCreate, db: Session = Depends(get_db)):
    return solve_schedule(payload, db)


@router.post("/generate/stream")
async def stream_schedule(payload: ScheduleBatchCreate):
    events = SimpleQueue()

    def emit(event, **fields):
        events.put(json.dumps(dict(event=event, **fields), ensure_ascii=False) + "\n")

    def run():
        try:
            with SessionLocal() as db:
                batch = solve_schedule(payload, db, emit)
                emit("result", batch=ScheduleBatchResponse.model_validate(batch).model_dump(mode="json"))
        except HTTPException as error:
            emit("error", message=error.detail)
        except Exception:
            logging.getLogger(__name__).exception("Optimasi jadwal gagal")
            emit("error", message="Terjadi kesalahan saat menjalankan optimasi.")

    async def stream():
        worker = asyncio.get_running_loop().run_in_executor(None, run)
        yield json.dumps(dict(event="log", message="Menyiapkan input dan model CP-SAT…")) + "\n"
        while True:
            finished = worker.done()
            try:
                yield events.get_nowait()
            except Empty:
                if finished:
                    break
                await asyncio.sleep(0.05)

    return StreamingResponse(stream(), media_type="application/x-ndjson", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


def solve_schedule(payload, db, on_progress=None):
    """
    Core Pipeline:
    1. Siapkan data master sesuai semester target (1, 3, 5, 7)
    2. Jalankan ML Lapis 1 (Semantic Clustering) untuk conflict weight matrix
    3. Jalankan ML Lapis 2 (Pattern Learner) untuk warm-start hints
    4. Jalankan Google OR-Tools CP-SAT Solver
    5. Simpan hasil jadwal ke database
    """
    semesters = payload.semesters or [1, 3, 5, 7]
    inputs = payload.inputs
    require_open_workspace(db, payload.workspace_id)
    if inputs is not None:
        allowed = {"Ganjil": {1, 3, 5, 7}, "Genap": {2, 4, 6, 8}}.get(payload.semester_akademik, set())
        if not set(semesters).issubset(allowed):
            raise HTTPException(422, "Semester penugasan tidak sesuai dengan periode workspace.")

    # Ambil courses, classes, rooms, timeslots, lecturers
    courses = catalog_query(db, Course, payload.workspace_id).filter(Course.semester.in_(semesters)).all()
    classes = db.query(AcademicClass).filter(AcademicClass.semester.in_(semesters)).all()
    rooms = catalog_query(db, Room, payload.workspace_id).all()
    timeslots = db.query(TimeSlot).all()
    lecturers = catalog_query(db, Lecturer, payload.workspace_id).all()
    if inputs is not None:
        room_ids = set(inputs.room_ids)
        rooms = [room for room in rooms if room.id in room_ids]
        course_ids = {a.course_id for a in inputs.assignments}
        courses = [course for course in courses if course.id in course_ids]
        room_blocks = inputs.room_blocks
        lecturer_prefs = inputs.lecturer_unavailability
        if not rooms or {room.id for room in rooms} != room_ids or not inputs.assignments:
            raise HTTPException(422, "Pilih ruangan dan penugasan yang masih tersedia sebelum menjalankan optimasi.")
    else:
        room_blocks = db.query(RoomBlock).all()
        lecturer_prefs = db.query(LecturerPreference).all()

    if not courses or not classes:
        raise HTTPException(status_code=400, detail="Data courses atau classes untuk semester ini kosong.")

    # Buat assignment map: (course_id, class_id) -> lecturer_id
    assignment_map = {}
    if inputs is not None:
        course_by_id = {c.id: c for c in courses}
        class_by_id = {cl.id: cl for cl in classes}
        lecturer_ids = {l.id for l in lecturers}
        for a in inputs.assignments:
            key = (a.course_id, a.class_id)
            course = course_by_id.get(a.course_id)
            cls = class_by_id.get(a.class_id)
            if (key in assignment_map or course is None or cls is None
                    or course.semester != cls.semester or a.lecturer_id not in lecturer_ids):
                raise HTTPException(422, "Penugasan ganda atau mata kuliah, kelas, dan dosen tidak cocok dengan periode.")
            assignment_map[key] = a.lecturer_id
    else:
        lecturer_ids = {lecturer.id for lecturer in lecturers}
        for a in legacy_assignment_rows(db):
            if a['lecturer_id'] in lecturer_ids:
                assignment_map[(a["course_id"], a["class_id"])] = a["lecturer_id"]

    # Buat list tasks penjadwalan
    tasks = []
    default_lecturer_id = lecturers[0].id if lecturers else 1

    for c in courses:
        classes_in_sem = [cls for cls in classes if cls.semester == c.semester]
        for cls in classes_in_sem:
            if inputs is not None and (c.id, cls.id) not in assignment_map:
                continue
            lec_id = assignment_map.get((c.id, cls.id), default_lecturer_id)
            for sks, is_lab in ((c.sks_teori, False), (c.sks_praktikum, True)):
                if sks > 0:
                    tasks.append({"course_id": c.id, "class_id": cls.id, "lecturer_id": lec_id,
                                  "total_sks": sks, "is_lab": is_lab, "tipe": c.tipe, "semester": c.semester})

    # 1. ML Lapis 1: Semantic Clustering
    ml_conflict_weights = {}
    if payload.use_ml_clustering:
        elective_courses_dict = [
            {"id": c.id, "nama_mk": c.nama_mk, "tipe": c.tipe}
            for c in courses if c.tipe == "pilihan"
        ]
        if len(elective_courses_dict) >= 2:
            clusterer = CourseSemanticClusterer()
            _, ml_conflict_weights, _ = clusterer.fit_clusters(elective_courses_dict)

    # 2. ML Lapis 2: Warm-Start Hints
    warmstart_hints = []
    if payload.use_ml_warmstart:
        learner = HistoricalPatternLearner()
        # Fallback heuristic jika belum ada trained model
        available_slots_dict = [{"id": s.id, "sks": s.sks, "hari": s.hari} for s in timeslots]
        available_rooms_dict = [{"id": r.id, "kategori": r.kategori, "kapasitas": r.kapasitas} for r in rooms]
        warmstart_hints = learner.predict_hints(tasks, available_slots_dict, available_rooms_dict)

    # 3. CP-SAT Solver
    rooms_dict = [{"id": r.id, "kode_ruangan": r.kode_ruangan, "gedung": r.gedung, "kategori": r.kategori, "kapasitas": r.kapasitas} for r in rooms]
    slots_dict = [{"id": s.id, "hari": s.hari, "jam_mulai": s.jam_mulai, "jam_selesai": s.jam_selesai, "sks": s.sks, "sesi": s.sesi} for s in timeslots]
    lecturers_dict = [{"id": l.id, "dosen_id": l.dosen_id, "nama_dosen": l.nama_dosen} for l in lecturers]
    classes_dict = [{"id": cl.id, "nama_kelas": cl.nama_kelas, "semester": cl.semester, "jumlah_mahasiswa": cl.jumlah_mahasiswa} for cl in classes]
    blocks_dict = [{"room_id": b.room_id, "timeslot_id": s.id}
                   for b in room_blocks for s in timeslots if slot_overlaps_rule(s, b)]
    prefs_dict = [{"lecturer_id": p.lecturer_id, "timeslot_id": s.id, "tipe": "unavailable"}
                  for p in lecturer_prefs for s in timeslots
                  if (p.tipe or "").strip().lower() != "preferred" and slot_overlaps_rule(s, p)]

    scheduler = CP_SATScheduler(
        time_limit_seconds=payload.time_limit_seconds,
        num_workers=8
    )

    solve_res = scheduler.solve(
        tasks=tasks,
        rooms=rooms_dict,
        timeslots=slots_dict,
        lecturers=lecturers_dict,
        classes=classes_dict,
        room_blocks=blocks_dict,
        lecturer_preferences=prefs_dict,
        ml_conflict_weights=ml_conflict_weights,
        warmstart_hints=warmstart_hints,
        on_progress=on_progress,
    )

    if on_progress:
        on_progress("search_end", status=solve_res["status"], duration=solve_res["solve_time_seconds"],
                    date=datetime.now().isoformat(timespec="seconds"))
    if solve_res["status"] not in ("OPTIMAL", "FEASIBLE"):
        raise HTTPException(
            status_code=422,
            detail=f"Solver tidak dapat menemukan jadwal yang valid: {solve_res.get('message', solve_res['status'])}"
        )

    # 4. Simpan ke Database
    require_open_workspace(db, payload.workspace_id)
    batch = ScheduleBatch(
        workspace_id=payload.workspace_id,
        nama=payload.nama,
        semester_akademik=payload.semester_akademik,
        tahun_ajaran=payload.tahun_ajaran,
        status="draft",
        solver_status=solve_res["status"],
        solve_time_seconds=int(solve_res["solve_time_seconds"]),
        created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    )
    db.add(batch)
    db.flush()

    for item in solve_res["items"]:
        s_item = ScheduleItem(
            batch_id=batch.id,
            course_id=item["course_id"],
            class_id=item["class_id"],
            lecturer_id=item["lecturer_id"],
            room_id=item["room_id"],
            timeslot_id=item["timeslot_id"],
            is_manual_edited=False,
            tipe_pertemuan=item["tipe_pertemuan"],
        )
        db.add(s_item)

    db.commit()
    db.refresh(batch)
    return batch


@router.put("/items/{item_id}", response_model=ScheduleItemResponse)
def update_schedule_item(item_id: int, payload: ScheduleItemUpdate, db: Session = Depends(get_db)):
    """
    Edit manual jadwal (Drag & Drop) dengan validasi konflik real-time.
    """
    item = db.query(ScheduleItem).filter(ScheduleItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Schedule item not found")

    target_room_id = payload.room_id or item.room_id
    target_slot_id = payload.timeslot_id or item.timeslot_id
    target_lec_id = payload.lecturer_id or item.lecturer_id
    target_room = catalog_query(db, Room, item.batch.workspace_id).filter_by(id=target_room_id).first()
    if target_room is None:
        raise HTTPException(422, "Ruangan tidak ditemukan.")
    if not catalog_query(db, Lecturer, item.batch.workspace_id).filter_by(id=target_lec_id).first():
        raise HTTPException(422, "Dosen tidak ditemukan.")
    if item.tipe_pertemuan or target_room_id != item.room_id:
        requires_lab = item.tipe_pertemuan == "Praktikum" if item.tipe_pertemuan else item.course.sks_praktikum > 0
        if room_is_lab({"kategori": target_room.kategori, "kode_ruangan": target_room.kode_ruangan}) != requires_lab:
            raise HTTPException(422, "Sesi praktikum wajib di lab dan sesi teori wajib di ruang teori.")

    # Cek bentrok Ruangan
    room_clash = db.query(ScheduleItem).filter(
        ScheduleItem.batch_id == item.batch_id,
        ScheduleItem.id != item.id,
        ScheduleItem.room_id == target_room_id,
        ScheduleItem.timeslot_id == target_slot_id
    ).first()
    if room_clash:
        raise HTTPException(status_code=400, detail=f"Bentrok Ruangan! Ruangan sudah dipakai kelas {room_clash.academic_class.nama_kelas}")

    # Cek bentrok Dosen
    lec_clash = db.query(ScheduleItem).filter(
        ScheduleItem.batch_id == item.batch_id,
        ScheduleItem.id != item.id,
        ScheduleItem.lecturer_id == target_lec_id,
        ScheduleItem.timeslot_id == target_slot_id
    ).first()
    if lec_clash:
        raise HTTPException(status_code=400, detail=f"Bentrok Dosen! Dosen sudah mengajar kelas {lec_clash.academic_class.nama_kelas}")

    # Cek bentrok Kelas
    class_clash = db.query(ScheduleItem).filter(
        ScheduleItem.batch_id == item.batch_id,
        ScheduleItem.id != item.id,
        ScheduleItem.class_id == item.class_id,
        ScheduleItem.timeslot_id == target_slot_id
    ).first()
    if class_clash:
        raise HTTPException(status_code=400, detail=f"Bentrok Kelas! Kelas {item.academic_class.nama_kelas} sudah memiliki jadwal lain di slot ini")

    item.room_id = target_room_id
    item.timeslot_id = target_slot_id
    item.lecturer_id = target_lec_id
    item.is_manual_edited = True

    db.commit()
    db.refresh(item)
    return item


@router.get("/batches/{batch_id}/export/excel")
def export_batch_excel(batch_id: int, db: Session = Depends(get_db)):
    batch = db.query(ScheduleBatch).filter(ScheduleBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    excel_file = export_schedule_to_excel(export_rows(batch))
    filename = f"jadwal_kuliah_{batch.semester_akademik}_{batch.id}.xlsx"

    return StreamingResponse(
        excel_file,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


def export_rows(batch):
    return [
        {
            "hari": item.timeslot.hari,
            "jam_mulai": item.timeslot.jam_mulai,
            "jam_selesai": item.timeslot.jam_selesai,
            "kode_mk": item.course.kode_mk,
            "nama_mk": item.course.nama_mk,
            "total_sks": session_credits(item),
            "nama_kelas": item.academic_class.nama_kelas,
            "nama_dosen": item.lecturer.nama_dosen,
            "kode_ruangan": item.room.kode_ruangan,
            "gedung": item.room.gedung,
            "tipe_pertemuan": item.tipe_pertemuan or ("Praktikum" if item.course.sks_praktikum else "Teori"),
        }
        for item in batch.items
    ]


@router.get("/batches/{batch_id}/export/pdf")
def export_batch_pdf(batch_id: int, db: Session = Depends(get_db)):
    batch = db.query(ScheduleBatch).filter(ScheduleBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    pdf_file = export_schedule_to_pdf(export_rows(batch))
    filename = f"jadwal_kuliah_{batch.semester_akademik}_{batch.id}.pdf"

    return StreamingResponse(
        pdf_file,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )
