from datetime import UTC, date, datetime, time
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field

Role = Literal["patient", "doctor", "admin"]
AppointmentStatus = Literal["pending", "confirmed", "completed", "cancelled", "no_show"]


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


# Instants in responses always carry an explicit UTC offset, even when the database driver returns
# naive values (SQLite), so browsers never read them as local time.
UtcDatetime = Annotated[datetime, AfterValidator(_as_utc)]


def _wall_clock(value: time) -> time:
    if value.tzinfo is not None:
        raise ValueError("Use clinic-local times without a UTC offset")
    return value


ClinicTime = Annotated[time, AfterValidator(_wall_clock)]


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=10, max_length=128)


class LoginInput(BaseModel):
    email: EmailStr
    # Bounded so an oversized password cannot tie up the hashing worker.
    password: str = Field(max_length=128)


class RefreshInput(BaseModel):
    refresh_token: str = Field(max_length=2048)


class UserOut(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    role: Role
    model_config = ConfigDict(from_attributes=True)


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


class SpecialtyOut(BaseModel):
    id: int
    name: str
    description: str
    model_config = ConfigDict(from_attributes=True)


class SpecialtyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=300)


class AvailabilityRuleInput(BaseModel):
    weekday: int = Field(ge=0, le=6)
    start_time: ClinicTime
    end_time: ClinicTime


class DoctorCreate(UserCreate):
    specialty_id: int
    bio: str = Field(default="", max_length=2000)
    consultation_minutes: int = Field(default=30, ge=10, le=180)
    availability_rules: list[AvailabilityRuleInput] = Field(min_length=1)


class DoctorOut(BaseModel):
    id: int
    user_id: int
    full_name: str
    specialty_id: int
    specialty_name: str
    bio: str
    consultation_minutes: int


class TimeOffInput(BaseModel):
    starts_at: datetime
    ends_at: datetime
    reason: str = Field(default="", max_length=250)


class TimeOffOut(BaseModel):
    id: int
    starts_at: UtcDatetime
    ends_at: UtcDatetime
    reason: str
    model_config = ConfigDict(from_attributes=True)


class AppointmentCreate(BaseModel):
    doctor_id: int
    starts_at: datetime
    reason: str = Field(default="", max_length=500)


class AppointmentStatusUpdate(BaseModel):
    status: AppointmentStatus


class AppointmentOut(BaseModel):
    id: int
    doctor_id: int
    patient_id: int
    starts_at: UtcDatetime
    ends_at: UtcDatetime
    status: AppointmentStatus
    reason: str
    doctor_name: str | None = None
    patient_name: str | None = None
    model_config = ConfigDict(from_attributes=True)


class SlotOut(BaseModel):
    starts_at: UtcDatetime
    ends_at: UtcDatetime


class DaySlotsOut(BaseModel):
    day: date
    slots: list[SlotOut]


class DoctorOpeningsOut(BaseModel):
    doctor_id: int
    days: list[DaySlotsOut]


class AppointmentEventOut(BaseModel):
    id: int
    appointment_id: int
    actor_id: int | None
    actor_role: str
    event_type: str
    from_status: str | None
    to_status: str
    note: str
    created_at: UtcDatetime
    model_config = ConfigDict(from_attributes=True)