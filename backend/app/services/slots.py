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


def as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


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


def available_slots_range(
    db: Session,
    doctor: DoctorProfile,
    start_day: date,
    days: int,
) -> dict[date, list[tuple[datetime, datetime]]]:
    """Compute open consultation slots across a contiguous day window using 3 bulk queries."""
    target_days = [start_day + timedelta(days=offset) for offset in range(days)]
    weekdays = {day.weekday() for day in target_days}
    rules = db.scalars(
        select(WeeklyAvailabilityRule).where(
            WeeklyAvailabilityRule.doctor_id == doctor.id,
            WeeklyAvailabilityRule.weekday.in_(weekdays),
        )
    ).all()
    rules_by_weekday: dict[int, list[WeeklyAvailabilityRule]] = {}
    for rule in rules:
        rules_by_weekday.setdefault(rule.weekday, []).append(rule)

    range_start = datetime.combine(start_day, time.min, tzinfo=CLINIC_TIMEZONE).astimezone(UTC)
    range_end = datetime.combine(start_day + timedelta(days=days), time.min, tzinfo=CLINIC_TIMEZONE).astimezone(UTC)
    time_off = db.scalars(
        select(TimeOff).where(
            TimeOff.doctor_id == doctor.id,
            TimeOff.starts_at < range_end,
            TimeOff.ends_at > range_start,
        )
    ).all()
    booked = db.scalars(
        select(Appointment).where(
            Appointment.doctor_id == doctor.id,
            Appointment.status.in_(ACTIVE_STATUSES),
            Appointment.starts_at < range_end,
            Appointment.ends_at > range_start,
        )
    ).all()
    blocked = [(as_utc(item.starts_at), as_utc(item.ends_at)) for item in [*time_off, *booked]]
    duration = timedelta(minutes=doctor.consultation_minutes)
    now = datetime.now(UTC)

    result: dict[date, list[tuple[datetime, datetime]]] = {}
    for day in target_days:
        day_rules = rules_by_weekday.get(day.weekday(), [])
        slots: list[tuple[datetime, datetime]] = []
        for rule in day_rules:
            cursor = datetime.combine(day, rule.start_time, tzinfo=CLINIC_TIMEZONE)
            finish = datetime.combine(day, rule.end_time, tzinfo=CLINIC_TIMEZONE)
            while cursor + duration <= finish:
                slot_start = cursor.astimezone(UTC)
                slot_end = (cursor + duration).astimezone(UTC)
                if slot_start > now and not any(slot_start < end and slot_end > start for start, end in blocked):
                    slots.append((slot_start, slot_end))
                cursor += duration
        result[day] = sorted(slots)
    return result


def available_slots(db: Session, doctor: DoctorProfile, day: date) -> list[tuple[datetime, datetime]]:
    return available_slots_range(db, doctor, day, 1)[day]