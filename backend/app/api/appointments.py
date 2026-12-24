from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.dependencies import get_current_user, require_roles
from app.models import Appointment, AppointmentEvent, DoctorProfile, User
from app.schemas import AppointmentCreate, AppointmentEventOut, AppointmentOut, AppointmentStatusUpdate
from app.services.appointments import (
    book_appointment,
    cancel_appointment,
    get_appointment,
    record_appointment_event,
    transition_appointment_status,
)
from app.services.idempotency import (
    claim_idempotency_key,
    complete_idempotency_key,
    compute_request_hash,
    release_idempotency_key,
)
from app.services.slots import ACTIVE_STATUSES

router = APIRouter(prefix="/appointments", tags=["appointments"])


def _appointment_query():
    return select(Appointment).options(
        joinedload(Appointment.doctor_profile).joinedload(DoctorProfile.user),
        joinedload(Appointment.patient),
    )


def _require_doctor_profile(user: User) -> DoctorProfile:
    if user.doctor_profile is None:
        raise HTTPException(409, "Doctor profile is missing")
    return user.doctor_profile


@router.get("", response_model=list[AppointmentOut])
def list_appointments(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    status_filter: str | None = Query(default=None, alias="status"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Appointment]:
    query = _appointment_query()
    if user.role == "patient":
        query = query.where(Appointment.patient_id == user.id)
    elif user.role == "doctor":
        profile = _require_doctor_profile(user)
        query = query.where(Appointment.doctor_id == profile.id)
    if status_filter:
        query = query.where(Appointment.status == status_filter)
    return list(db.scalars(query.order_by(Appointment.starts_at.desc()).offset((page - 1) * page_size).limit(page_size)).all())


@router.post("", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
def create_appointment(
    payload: AppointmentCreate,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
) -> Appointment | JSONResponse:
    claim = None
    if idempotency_key is not None:
        claim, replay = claim_idempotency_key(
            db,
            user_id=user.id,
            scope="appointments:create",
            key=idempotency_key,
            request_hash=compute_request_hash(payload),
        )
        if replay is not None:
            return replay

    try:
        appointment = book_appointment(db, user, payload.doctor_id, payload.starts_at, payload.reason, commit=False)
        loaded = get_appointment(db, appointment.id)
        if claim is not None:
            complete_idempotency_key(
                db,
                claim,
                status_code=status.HTTP_201_CREATED,
                payload=AppointmentOut.model_validate(loaded),
            )
        db.commit()
        db.refresh(loaded)
        return loaded
    except Exception:
        release_idempotency_key(db, claim)
        raise


@router.post("/{appointment_id}/cancel", response_model=AppointmentOut)
def cancel(appointment_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Appointment:
    appointment = get_appointment(db, appointment_id)
    if user.role == "doctor":
        profile = _require_doctor_profile(user)
        if appointment.doctor_id != profile.id:
            raise HTTPException(404, "Appointment not found")
    return cancel_appointment(db, appointment, user)


@router.post("/{appointment_id}/reschedule", response_model=AppointmentOut)
def reschedule(
    appointment_id: int,
    payload: AppointmentCreate,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
) -> Appointment | JSONResponse:
    claim = None
    if idempotency_key is not None:
        claim, replay = claim_idempotency_key(
            db,
            user_id=user.id,
            scope=f"appointments:reschedule:{appointment_id}",
            key=idempotency_key,
            request_hash=compute_request_hash(payload),
        )
        if replay is not None:
            return replay

    try:
        existing = get_appointment(db, appointment_id)
        if existing.patient_id != user.id:
            raise HTTPException(404, "Appointment not found")
        starts_at = existing.starts_at if existing.starts_at.tzinfo else existing.starts_at.replace(tzinfo=UTC)
        if starts_at - datetime.now(UTC) < timedelta(hours=2):
            raise HTTPException(409, "Appointments cannot be rescheduled within 2 hours")
        if existing.status not in ACTIVE_STATUSES:
            raise HTTPException(409, "Appointment is not active")

        prior_status = existing.status
        existing.status = "cancelled"
        record_appointment_event(
            db,
            existing,
            user,
            "rescheduled",
            prior_status,
            "cancelled",
            note=f"Rescheduled to doctor {payload.doctor_id}",
        )
        db.flush()
        replacement = book_appointment(
            db,
            user,
            payload.doctor_id,
            payload.starts_at,
            payload.reason,
            commit=False,
            event_type="created",
        )
        loaded = get_appointment(db, replacement.id)
        if claim is not None:
            complete_idempotency_key(
                db,
                claim,
                status_code=status.HTTP_200_OK,
                payload=AppointmentOut.model_validate(loaded),
            )
        db.commit()
        db.refresh(loaded)
        return loaded
    except Exception:
        release_idempotency_key(db, claim)
        raise


@router.get("/admin/all", response_model=list[AppointmentOut])
def all_appointments(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> list[Appointment]:
    return list(db.scalars(_appointment_query().order_by(Appointment.starts_at.desc()).offset((page - 1) * page_size).limit(page_size)).all())


@router.patch("/admin/{appointment_id}", response_model=AppointmentOut)
def update_admin_appointment(
    appointment_id: int,
    payload: AppointmentStatusUpdate,
    user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> Appointment:
    appointment = get_appointment(db, appointment_id)
    return transition_appointment_status(db, appointment, payload.status, user)


@router.get("/{appointment_id}/events", response_model=list[AppointmentEventOut])
def appointment_events(
    appointment_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AppointmentEvent]:
    appointment = get_appointment(db, appointment_id)
    if user.role == "patient" and appointment.patient_id != user.id:
        raise HTTPException(404, "Appointment not found")
    if user.role == "doctor":
        profile = _require_doctor_profile(user)
        if appointment.doctor_id != profile.id:
            raise HTTPException(404, "Appointment not found")
    return list(
        db.scalars(
            select(AppointmentEvent)
            .where(AppointmentEvent.appointment_id == appointment.id)
            .order_by(AppointmentEvent.created_at.asc(), AppointmentEvent.id.asc())
        ).all()
    )