from datetime import date, datetime, time, timedelta, timezone
import uuid

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.repositories import admin_statistics as repo


def _utc_bounds(date_from: date | None, date_to: date | None):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail={"error_code": "INVALID_DATE_RANGE", "message": "Start date must be on or before end date"})
    start = datetime.combine(date_from, time.min, tzinfo=timezone.utc) if date_from else None
    end = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=timezone.utc) if date_to else None
    return start, end


def get_system_statistics(db: Session, group_by: str, page: int, size: int, search: str | None,
                          entity_id: uuid.UUID | None, date_from: date | None, date_to: date | None):
    start, end = _utc_bounds(date_from, date_to)
    if group_by == "class":
        summary, items, total = repo.class_statistics(db, page=page, size=size, search=search,
            class_id=entity_id, date_from=start, date_to_exclusive=end)
        return {"group_by": group_by, "summary": summary, "classes": items, "exams": [], "total": total, "page": page, "size": size}
    summary, items, total = repo.exam_statistics(db, page=page, size=size, search=search,
        exam_id=entity_id, date_from=start, date_to_exclusive=end)
    return {"group_by": group_by, "summary": summary, "classes": [], "exams": items, "total": total, "page": page, "size": size}
