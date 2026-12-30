from datetime import UTC, datetime, timedelta
import hashlib
import json
from typing import Any

from fastapi import HTTPException, status
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import IdempotencyRecord


def compute_request_hash(payload: BaseModel | dict[str, Any]) -> str:
    """Compute a stable SHA-256 hash of a validated request payload."""
    normalized = payload.model_dump(mode="json") if isinstance(payload, BaseModel) else jsonable_encoder(payload)
    encoded = json.dumps(normalized, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def claim_idempotency_key(
    db: Session,
    *,
    user_id: int,
    scope: str,
    key: str,
    request_hash: str,
    ttl_hours: int = 24,
) -> tuple[IdempotencyRecord | None, JSONResponse | None]:
    """Atomically claim an idempotency key or replay a stored response.

    Returns `(record, None)` when the caller owns a fresh `in_progress` claim,
    or `(None, response)` when a completed response should be replayed.
    """
    cleaned = key.strip()
    if not cleaned or len(cleaned) > 128:
        raise HTTPException(422, "Idempotency-Key must be between 1 and 128 characters")

    now = datetime.now(UTC)
    # Expired keys can never be replayed; clearing them here keeps the table bounded without a scheduled job.
    db.execute(
        delete(IdempotencyRecord)
        .where(IdempotencyRecord.user_id == user_id, IdempotencyRecord.expires_at <= now)
        .execution_options(synchronize_session=False)
    )
    record = IdempotencyRecord(
        user_id=user_id,
        scope=scope,
        key=cleaned,
        request_hash=request_hash,
        state="in_progress",
        expires_at=now + timedelta(hours=ttl_hours),
    )
    db.add(record)
    try:
        db.commit()
        db.refresh(record)
        return record, None
    except IntegrityError:
        db.rollback()

    existing = db.scalar(
        select(IdempotencyRecord).where(
            IdempotencyRecord.user_id == user_id,
            IdempotencyRecord.scope == scope,
            IdempotencyRecord.key == cleaned,
        )
    )
    if existing is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Idempotency key conflict; please retry")
    expires_at = existing.expires_at.replace(tzinfo=UTC) if existing.expires_at.tzinfo is None else existing.expires_at
    if expires_at <= now:
        db.execute(delete(IdempotencyRecord).where(IdempotencyRecord.id == existing.id))
        db.commit()
        replacement = IdempotencyRecord(
            user_id=user_id,
            scope=scope,
            key=cleaned,
            request_hash=request_hash,
            state="in_progress",
            expires_at=now + timedelta(hours=ttl_hours),
        )
        db.add(replacement)
        try:
            db.commit()
            db.refresh(replacement)
            return replacement, None
        except IntegrityError:
            db.rollback()
            raise HTTPException(status.HTTP_409_CONFLICT, "A request with this Idempotency-Key is already in progress")
    if existing.request_hash != request_hash:
        raise HTTPException(422, "Idempotency-Key reused with a different request payload")
    if existing.state != "completed" or existing.status_code is None or existing.response_body is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "A request with this Idempotency-Key is already in progress")
    return None, JSONResponse(status_code=existing.status_code, content=json.loads(existing.response_body))


def complete_idempotency_key(
    db: Session,
    record: IdempotencyRecord,
    *,
    status_code: int,
    payload: Any,
) -> None:
    """Persist the completed response on an idempotency record in the active transaction."""
    record.state = "completed"
    record.status_code = status_code
    record.response_body = json.dumps(jsonable_encoder(payload), separators=(",", ":"))
    db.add(record)


def release_idempotency_key(db: Session, record: IdempotencyRecord | None) -> None:
    """Delete an in-progress idempotency claim after a failed or aborted attempt."""
    if record is None:
        return
    db.rollback()
    db.execute(delete(IdempotencyRecord).where(IdempotencyRecord.id == record.id, IdempotencyRecord.state == "in_progress"))
    db.commit()
