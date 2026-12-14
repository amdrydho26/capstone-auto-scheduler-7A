import json
import os
import re
from collections import defaultdict
from pathlib import Path

from openpyxl import load_workbook
from sqlalchemy import Column, String, Text

from app.core.database import Base
from app.models.entities import (
    AcademicClass, Course, CourseLecturerAssignment, DeletedWorkspace, Lecturer,
    LecturerPreference, Room, RoomBlock,
)


MODEL_DIR = Path(os.environ['SRI_MODEL_DIR']) if os.environ.get('SRI_MODEL_DIR') else (
    Path(__file__).resolve().parents[3]
)
WORKSPACE_ID = 'ws-template-jadwal-prodi'


class ImportedWorkspace(Base):
    __tablename__ = 'imported_workspaces'
    id = Column(String(50), primary_key=True)
    payload = Column(Text, nullable=False)


def get_prodi_reference(db):
    reference = db.get(ImportedWorkspace, WORKSPACE_ID)
    return json.loads(reference.payload) if reference else None


def seed_prodi_workspace(db):
    source = MODEL_DIR / 'data' / 'Template_Input_Jadwal_Prodi.xlsx'
    if (db.get(ImportedWorkspace, WORKSPACE_ID) or db.get(DeletedWorkspace, WORKSPACE_ID)
            or not source.is_file()):
        return

    book = load_workbook(source, read_only=True, data_only=True)
    try:
        assignments, curriculum, unavailable, rooms, blocks = [
            [row for row in sheet.iter_rows(min_row=5, values_only=True) if row[0] is not None]
            for sheet in book.worksheets
        ]
    finally:
        book.close()

    def find_or_add(model, key, value, **fields):
        item = db.query(model).filter_by(**{key: value}).first()
        if item is None:
            item = model(**{key: value}, **fields)
            db.add(item)
            db.flush()
        return item

    semester_by_course = {code: semester for code, _, semester, _, _ in assignments}
    course_ids, room_ids = {}, {}
    snapshot = {'courses': [], 'rooms': [], 'assignments_input': [], 'room_blocks': [],
                'lecturer_unavailability': [], 'room_blocks_complete': True, 'lecturer_preferences_complete': True}

    for code, name, english, theory, lab, total, kind, category, group, prerequisite in curriculum:
        fields = dict(nama_mk=name, sks_teori=theory, sks_praktikum=lab, total_sks=total,
                      semester=semester_by_course[code], tipe='pilihan' if 'pilihan' in str(kind).lower() else 'wajib',
                      tipe_ruangan='Kelas Praktikum' if lab else 'Kelas Teori')
        course = find_or_add(Course, 'kode_mk', code, **fields)
        for key, value in fields.items():
            setattr(course, key, value)
        course_ids[code] = course.id
        snapshot['courses'].append(dict(id=course.id, origin='import', nama_inggris=english,
                                        kategori_kurikulum=category, rumpun_peminatan=group, prasyarat=prerequisite))

    for code, building, category in rooms:
        room = find_or_add(Room, 'kode_ruangan', code, gedung=building, kategori=category)
        room.gedung, room.kategori = building, category
        room_ids[code] = room.id
        snapshot['rooms'].append(dict(id=room.id, origin='import'))

    def lecturer_key(name):
        return re.sub(r'[^\w]', '', name.casefold())

    lecturers = {lecturer_key(row.nama_dosen): row for row in db.query(Lecturer)}
    taken_codes = {row.dosen_id for row in lecturers.values()}
    for name in sorted({row[4] for row in assignments} | {row[0] for row in unavailable}):
        if lecturer_key(name) not in lecturers:
            code = next(f'XLS{i:03}' for i in range(1, len(taken_codes) + 2) if f'XLS{i:03}' not in taken_codes)
            taken_codes.add(code)
            lecturers[lecturer_key(name)] = find_or_add(Lecturer, 'dosen_id', code, nama_dosen=name)

    offerings = defaultdict(set)
    for code, _, semester, class_name, name in assignments:
        cls = find_or_add(AcademicClass, 'nama_kelas', class_name, semester=semester)
        lecturer_id = lecturers[lecturer_key(name)].id
        course_id = course_ids[code]
        offerings[course_id, lecturer_id].add(cls.id)
        snapshot['assignments_input'].append(dict(course_id=course_id, class_id=cls.id,
                                                   lecturer_id=lecturer_id, origin='import'))

    for (course_id, lecturer_id), class_ids in offerings.items():
        existing = db.query(CourseLecturerAssignment).filter_by(course_id=course_id, lecturer_id=lecturer_id).all()
        known = {int(value) for row in existing for value in (row.target_class_ids or '').split(',') if value.strip().isdigit()}
        if class_ids - known:
            db.add(CourseLecturerAssignment(course_id=course_id, lecturer_id=lecturer_id,
                                           target_class_ids=','.join(map(str, sorted(class_ids - known)))))

    for rows, key, model, reference, ids in (
        (blocks, 'room_blocks', RoomBlock, 'room_id', room_ids),
        (unavailable, 'lecturer_unavailability', LecturerPreference, 'lecturer_id',
         {row[0]: lecturers[lecturer_key(row[0])].id for row in unavailable}),
    ):
        for name, day, start, end, note in rows:
            fields = {reference: ids[name], 'hari': day, 'jam_mulai': str(start)[:5], 'jam_selesai': str(end)[:5]}
            if model is RoomBlock:
                fields['keterangan'] = note
            else:
                fields['tipe'] = 'unavailable'
            item = db.query(model).filter_by(**fields).first()
            if item is None:
                item = model(**fields)
                db.add(item)
                db.flush()
            snapshot[key].append(dict(fields, id=item.id, keterangan=note,
                                      **({'kode_ruangan': name} if model is RoomBlock else {'nama_dosen': name})))

    workspace = dict(id=WORKSPACE_ID, name='Jadwal Prodi (Template Excel)', type='Ganjil', tahun_akademik='2026/2027',
                     activeBatchId=None, importedFrom=source.name, snapshot=snapshot, completedSteps=[1, 2, 3, 4, 5])
    db.add(ImportedWorkspace(id=WORKSPACE_ID, payload=json.dumps(workspace)))
    db.commit()