from datetime import date, datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models import DoctorProfile, Specialty, User
from app.schemas import DaySlotsOut, DoctorOpeningsOut, DoctorOut, SlotOut, SpecialtyOut
from app.services.appointments import get_active_doctor
from app.services.slots import available_slots, available_slots_bulk, available_slots_range, clinic_today, require_bookable_day

router = APIRouter(tags=["doctors"])


def _days_output(slots_by_day: dict[date, list[tuple[datetime, datetime]]]) -> list[DaySlotsOut]:
    return [
        DaySlotsOut(day=day, slots=[SlotOut(starts_at=start, ends_at=end) for start, end in slots_by_day[day]])
        for day in sorted(slots_by_day)
    ]


def doctor_output(profile: DoctorProfile) -> DoctorOut:
    return DoctorOut(
        id=profile.id,
        user_id=profile.user_id,
        full_name=profile.user.full_name,
        specialty_id=profile.specialty_id,
        specialty_name=profile.specialty.name,
        bio=profile.bio,
        consultation_minutes=profile.consultation_minutes,
    )


@router.get("/specialties", response_model=list[SpecialtyOut])
def specialties(db: Session = Depends(get_db)) -> list[Specialty]:
    return list(db.scalars(select(Specialty).order_by(Specialty.name)).all())


@router.get("/doctors", response_model=list[DoctorOut])
def doctors(
    specialty_id: int | None = None,
    search: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> list[DoctorOut]:
    query = (
        select(DoctorProfile)
        .join(DoctorProfile.user)
        .join(DoctorProfile.specialty)
        .options(joinedload(DoctorProfile.user), joinedload(DoctorProfile.specialty))
        .where(User.is_active.is_(True))
    )
    if specialty_id is not None:
        query = query.where(DoctorProfile.specialty_id == specialty_id)
    if search:
        normalized_search = search.strip().lower()
        if normalized_search:
            query = query.where(
                or_(
                    func.lower(User.full_name).contains(normalized_search, autoescape=True),
                    func.lower(Specialty.name).contains(normalized_search, autoescape=True),
                )
            )
    rows = db.scalars(query.order_by(User.full_name, DoctorProfile.id).offset((page - 1) * page_size).limit(page_size)).all()
    return [doctor_output(profile) for profile in rows]


@router.get("/doctors/openings", response_model=list[DoctorOpeningsOut])
def doctor_openings(
    ids: list[int] = Query(min_length=1, max_length=100),
    days: int = Query(default=7, ge=1, le=14),
    db: Session = Depends(get_db),
) -> list[DoctorOpeningsOut]:
    """Open slots from today for several doctors at once; unknown and inactive doctors are left out."""
    profiles = db.scalars(
        select(DoctorProfile).join(DoctorProfile.user).where(DoctorProfile.id.in_(ids), User.is_active.is_(True)).order_by(DoctorProfile.id)
    ).all()
    if not profiles:
        return []
    openings = available_slots_bulk(db, profiles, clinic_today(), days)
    return [DoctorOpeningsOut(doctor_id=profile.id, days=_days_output(openings[profile.id])) for profile in profiles]


@router.get("/doctors/{doctor_id}", response_model=DoctorOut)
def doctor_detail(doctor_id: int, db: Session = Depends(get_db)) -> DoctorOut:
    return doctor_output(get_active_doctor(db, doctor_id))


@router.get("/doctors/{doctor_id}/slots", response_model=list[SlotOut])
def doctor_slots(doctor_id: int, day: date, db: Session = Depends(get_db)) -> list[SlotOut]:
    require_bookable_day(day)
    profile = get_active_doctor(db, doctor_id)
    return [SlotOut(starts_at=start, ends_at=end) for start, end in available_slots(db, profile, day)]


@router.get("/doctors/{doctor_id}/availability-range", response_model=list[DaySlotsOut])
def doctor_availability_range(
    doctor_id: int,
    start_day: date | None = None,
    days: int = Query(default=7, ge=1, le=14),
    db: Session = Depends(get_db),
) -> list[DaySlotsOut]:
    """Return open slots for an active doctor across a multi-day window (clinic timezone)."""
    effective_start = start_day or clinic_today()
    require_bookable_day(effective_start)
    profile = get_active_doctor(db, doctor_id)
    return _days_output(available_slots_range(db, profile, effective_start, days))
