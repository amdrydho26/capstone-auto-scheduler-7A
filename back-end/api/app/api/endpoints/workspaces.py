from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import Course, DeletedWorkspace, Lecturer, Room, ScheduleBatch, ScheduleItem


router = APIRouter(prefix='/workspaces', tags=['Workspaces'])


@router.get('/deleted', response_model=list[str])
def get_deleted_workspaces(db: Session = Depends(get_db)):
    return [row.id for row in db.query(DeletedWorkspace).all()]


@router.delete('/{workspace_id}', status_code=204)
def delete_workspace(workspace_id: Annotated[str, Path(max_length=50)], db: Session = Depends(get_db)):
    if not db.get(DeletedWorkspace, workspace_id):
        db.add(DeletedWorkspace(id=workspace_id))

    for batch in db.query(ScheduleBatch).filter_by(workspace_id=workspace_id):
        db.delete(batch)
    db.flush()

    for model, item_field in ((Course, ScheduleItem.course_id), (Room, ScheduleItem.room_id),
                              (Lecturer, ScheduleItem.lecturer_id)):
        for entry in db.query(model).filter_by(workspace_id=workspace_id):
            if db.query(ScheduleItem.id).filter(item_field == entry.id).first():
                raise HTTPException(409, 'Data workspace masih dipakai oleh jadwal lain.')
            db.delete(entry)

    db.commit()
    return Response(status_code=204)