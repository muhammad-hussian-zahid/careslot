from collections.abc import Sequence
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Appointment, DoctorProfile, TimeOff, WeeklyAvailabilityRule
from app.schemas import AvailabilityRuleInput

CLINIC_TIMEZONE = ZoneInfo(settings.clinic_timezone)
ACTIVE_STATUSES = ("pending", "confirmed")
# Slots are only computed (and bookable) this far ahead.
BOOKING_HORIZON_DAYS = 365


def as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def clinic_today() -> date:
    return datetime.now(UTC).astimezone(CLINIC_TIMEZONE).date()


def require_bookable_day(day: date) -> None:
    """Reject days in the past or beyond the booking horizon."""
    today = clinic_today()
    if day < today:
        raise HTTPException(422, "Date must not be in the past")
    if day > today + timedelta(days=BOOKING_HORIZON_DAYS):
        raise HTTPException(422, f"Choose a date within the next {BOOKING_HORIZON_DAYS} days")


def validate_availability_rules(rules: Sequence[AvailabilityRuleInput]) -> None:
    """Ensure weekly availability rules are non-empty, positive-duration, and non-overlapping per weekday."""
    if not rules:
        raise HTTPException(422, "Choose at least one valid weekly availability period")
    by_weekday: dict[int, list[AvailabilityRuleInput]] = {}
    for rule in rules:
        if rule.end_time <= rule.start_time:
            raise HTTPException(422, "Availability end time must be after start time")
        by_weekday.setdefault(rule.weekday, []).append(rule)
    for day_rules in by_weekday.values():
        ordered = sorted(day_rules, key=lambda item: (item.start_time, item.end_time))
        for prev, curr in zip(ordered, ordered[1:]):
            if curr.start_time < prev.end_time:
                raise HTTPException(422, "Availability periods on the same weekday must not overlap")


Slots = dict[date, list[tuple[datetime, datetime]]]


def available_slots_range(db: Session, doctor: DoctorProfile, start_day: date, days: int) -> Slots:
    return available_slots_bulk(db, [doctor], start_day, days)[doctor.id]


def available_slots_bulk(db: Session, doctors: Sequence[DoctorProfile], start_day: date, days: int) -> dict[int, Slots]:
    """Compute open slots per doctor across a day window using 3 queries, however many doctors are asked for."""
    doctor_ids = [doctor.id for doctor in doctors]
    target_days = [start_day + timedelta(days=offset) for offset in range(days)]
    weekdays = {day.weekday() for day in target_days}
    rules = db.scalars(
        select(WeeklyAvailabilityRule).where(
            WeeklyAvailabilityRule.doctor_id.in_(doctor_ids),
            WeeklyAvailabilityRule.weekday.in_(weekdays),
        )
    ).all()
    rules_by_doctor: dict[tuple[int, int], list[WeeklyAvailabilityRule]] = {}
    for rule in rules:
        rules_by_doctor.setdefault((rule.doctor_id, rule.weekday), []).append(rule)

    range_start = datetime.combine(start_day, time.min, tzinfo=CLINIC_TIMEZONE).astimezone(UTC)
    range_end = datetime.combine(start_day + timedelta(days=days), time.min, tzinfo=CLINIC_TIMEZONE).astimezone(UTC)
    time_off = db.scalars(
        select(TimeOff).where(
            TimeOff.doctor_id.in_(doctor_ids),
            TimeOff.starts_at < range_end,
            TimeOff.ends_at > range_start,
        )
    ).all()
    booked = db.scalars(
        select(Appointment).where(
            Appointment.doctor_id.in_(doctor_ids),
            Appointment.status.in_(ACTIVE_STATUSES),
            Appointment.starts_at < range_end,
            Appointment.ends_at > range_start,
        )
    ).all()
    blocked_by_doctor: dict[int, list[tuple[datetime, datetime]]] = {}
    for item in [*time_off, *booked]:
        blocked_by_doctor.setdefault(item.doctor_id, []).append((as_utc(item.starts_at), as_utc(item.ends_at)))
    now = datetime.now(UTC)

    result: dict[int, Slots] = {}
    for doctor in doctors:
        duration = timedelta(minutes=doctor.consultation_minutes)
        blocked = blocked_by_doctor.get(doctor.id, [])
        by_day: Slots = {}
        for day in target_days:
            slots: list[tuple[datetime, datetime]] = []
            for rule in rules_by_doctor.get((doctor.id, day.weekday()), []):
                cursor = datetime.combine(day, rule.start_time, tzinfo=CLINIC_TIMEZONE)
                finish = datetime.combine(day, rule.end_time, tzinfo=CLINIC_TIMEZONE)
                while cursor + duration <= finish:
                    slot_start = cursor.astimezone(UTC)
                    slot_end = (cursor + duration).astimezone(UTC)
                    if slot_start > now and not any(slot_start < end and slot_end > start for start, end in blocked):
                        slots.append((slot_start, slot_end))
                    cursor += duration
            by_day[day] = sorted(slots)
        result[doctor.id] = by_day
    return result


def available_slots(db: Session, doctor: DoctorProfile, day: date) -> list[tuple[datetime, datetime]]:
    return available_slots_range(db, doctor, day, 1)[day]