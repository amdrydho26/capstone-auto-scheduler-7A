from typing import Annotated, Optional

from fastapi import HTTPException, Query
from sqlalchemy import or_

from app.models.entities import DeletedWorkspace


WorkspaceId = Annotated[Optional[str], Query(min_length=1, max_length=50)]


def require_open_workspace(db, workspace_id):
    if workspace_id and db.get(DeletedWorkspace, workspace_id):
        raise HTTPException(410, 'Workspace ini sudah dihapus.')


def catalog_query(db, model, workspace_id):
    return db.query(model).filter(or_(model.workspace_id.is_(None), model.workspace_id == workspace_id))