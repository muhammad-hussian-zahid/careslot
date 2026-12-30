from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models import Appointment, AppointmentEvent, DoctorProfile, User
from app.services.slots import ACTIVE_STATUSES, BOOKING_HORIZON_DAYS, CLINIC_TIMEZONE, as_utc, available_slots

VALID_TRANSITIONS: dict[str, set[str]] = {
    "pending": {"confirmed", "cancelled"},
    "confirmed": {"completed", "no_show", "cancelled"},
    "completed": set(),
    "cancelled": set(),
    "no_show": set(),
}


def get_active_doctor(db: Session, doctor_id: int) -> DoctorProfile:
    """Return an active doctor profile with user and specialty preloaded, or raise 404."""
    doctor = db.scalar(
        select(DoctorProfile)
        .join(DoctorProfile.user)
        .options(joinedload(DoctorProfile.user), joinedload(DoctorProfile.specialty))
        .where(DoctorProfile.id == doctor_id, User.is_active.is_(True))
    )
    if doctor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Doctor not found")
    return doctor


def record_appointment_event(
    db: Session,
    appointment: Appointment,
    actor: User | None,
    event_type: str,
    from_status: str | None,
    to_status: str,
    note: str = "",
) -> AppointmentEvent:
    """Append an audit event for an appointment lifecycle transition."""
    event = AppointmentEvent(
        appointment_id=appointment.id,
        actor_id=actor.id if actor else None,
        actor_role=actor.role if actor else "system",
        event_type=event_type,
        from_status=from_status,
        to_status=to_status,
        note=note[:500],
    )
    db.add(event)
    return event


def book_appointment(
    db: Session,
    patient: User,
    doctor_id: int,
    starts_at: datetime,
    reason: str,
    *,
    commit: bool = True,
    event_type: str = "created",
) -> Appointment:
    if starts_at.tzinfo is None:
        raise HTTPException(422, "starts_at must include a timezone")
    doctor = get_active_doctor(db, doctor_id)
    if starts_at > datetime.now(UTC) + timedelta(days=BOOKING_HORIZON_DAYS):
        raise HTTPException(422, f"Choose a time within the next {BOOKING_HORIZON_DAYS} days")
    starts_at = starts_at.astimezone(UTC)
    clinic_date = starts_at.astimezone(CLINIC_TIMEZONE).date()
    candidate = next((slot for slot in available_slots(db, doctor, clinic_date) if slot[0] == starts_at), None)
    if candidate is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "That time slot is no longer available")

    patient_conflict = db.scalar(
        select(Appointment.id).where(
            Appointment.patient_id == patient.id,
            Appointment.status.in_(ACTIVE_STATUSES),
            Appointment.starts_at < candidate[1],
            Appointment.ends_at > candidate[0],
        )
    )
    if patient_conflict is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have an overlapping appointment at this time")

    appointment = Appointment(
        doctor_id=doctor.id,
        patient_id=patient.id,
        starts_at=candidate[0],
        ends_at=candidate[1],
        status="pending",
        reason=reason,
    )
    db.add(appointment)
    try:
        db.flush()
        record_appointment_event(db, appointment, patient, event_type, None, "pending")
        if commit:
            db.commit()
            db.refresh(appointment)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That time slot was just booked") from exc
    return appointment


def transition_appointment_status(
    db: Session,
    appointment: Appointment,
    new_status: str,
    actor: User,
    *,
    event_type: str = "status_changed",
    note: str = "",
) -> Appointment:
    """Validate and apply an appointment status transition with audit logging."""
    # Lock and re-read the row so a patient cancelling while a doctor confirms cannot overwrite each other.
    db.refresh(appointment, attribute_names=["status"], with_for_update=True)
    current_status = appointment.status
    allowed = VALID_TRANSITIONS.get(current_status, set())
    if new_status not in allowed:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Cannot change appointment from '{current_status}' to '{new_status}'",
        )
    if new_status in {"completed", "no_show"} and as_utc(appointment.starts_at) > datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "This visit hasn't started yet")
    appointment.status = new_status
    record_appointment_event(db, appointment, actor, event_type, current_status, new_status, note=note)
    db.commit()
    db.refresh(appointment)
    return appointment


def cancel_appointment(db: Session, appointment: Appointment, user: User) -> Appointment:
    if user.role == "patient":
        if appointment.patient_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found")
        starts_at = appointment.starts_at
        if starts_at.tzinfo is None:
            starts_at = starts_at.replace(tzinfo=UTC)
        if starts_at - datetime.now(UTC) < timedelta(hours=2):
            raise HTTPException(status.HTTP_409_CONFLICT, "Appointments cannot be cancelled within 2 hours")
    if appointment.status not in ACTIVE_STATUSES:
        raise HTTPException(status.HTTP_409_CONFLICT, "Appointment is not active")
    return transition_appointment_status(db, appointment, "cancelled", user, event_type="cancelled")


def get_appointment(db: Session, appointment_id: int) -> Appointment:
    appointment = db.scalar(
        select(Appointment)
        .options(joinedload(Appointment.doctor_profile).joinedload(DoctorProfile.user), joinedload(Appointment.patient))
        .where(Appointment.id == appointment_id)
    )
    if appointment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found")
    return appointment