from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi import HTTPException

from app.models import Appointment, TimeOff
from app.services.appointments import book_appointment, cancel_appointment
from app.services.slots import available_slots


def next_wednesday() -> date:
    today = date.today()
    return today + timedelta(days=(2 - today.weekday()) % 7 or 7)


def test_slots_subtract_time_off_and_booked_appointments(db_session, seeded):
    doctor = seeded["doctor"]
    patient = seeded["patient"]
    day = next_wednesday()
    starts = datetime.combine(day, time(10), tzinfo=ZoneInfo("Asia/Karachi")).astimezone(UTC)
    db_session.add(TimeOff(doctor_id=doctor.id, starts_at=starts, ends_at=starts + timedelta(minutes=30), reason="Leave"))
    db_session.add(Appointment(doctor_id=doctor.id, patient_id=patient.id, starts_at=starts + timedelta(hours=1), ends_at=starts + timedelta(hours=1, minutes=30), status="confirmed", reason=""))
    db_session.commit()
    slots = available_slots(db_session, doctor, day)
    assert [start.hour for start, _ in slots] == [4, 4, 5, 6]


def test_overlapping_booking_returns_conflict(db_session, seeded):
    doctor = seeded["doctor"]
    patient = seeded["patient"]
    day = next_wednesday()
    starts = datetime.combine(day, time(9), tzinfo=ZoneInfo("Asia/Karachi")).astimezone(UTC)
    book_appointment(db_session, patient, doctor.id, starts, "First")
    with pytest.raises(HTTPException) as error:
        book_appointment(db_session, patient, doctor.id, starts, "Second")
    assert error.value.status_code == 409


def test_patient_cannot_cancel_within_two_hours(db_session, seeded):
    patient = seeded["patient"]
    appointment = Appointment(doctor_id=seeded["doctor"].id, patient_id=patient.id, starts_at=datetime.now(UTC) + timedelta(hours=1), ends_at=datetime.now(UTC) + timedelta(hours=1, minutes=30), status="confirmed", reason="")
    db_session.add(appointment)
    db_session.commit()
    with pytest.raises(HTTPException) as error:
        cancel_appointment(db_session, appointment, patient)
    assert error.value.status_code == 409


def test_patient_can_cancel_more_than_two_hours_ahead(db_session, seeded):
    patient = seeded["patient"]
    starts = datetime.now(UTC) + timedelta(hours=3)
    appointment = Appointment(doctor_id=seeded["doctor"].id, patient_id=patient.id, starts_at=starts, ends_at=starts + timedelta(minutes=30), status="pending", reason="")
    db_session.add(appointment)
    db_session.commit()
    cancel_appointment(db_session, appointment, patient)
    assert appointment.status == "cancelled"


def test_patient_cannot_book_overlapping_appointments_across_doctors(db_session, seeded):
    from app.core.security import hash_password
    from app.models import DoctorProfile, User, WeeklyAvailabilityRule

    second_doc_user = User(email="doc2@test.local", full_name="Dr. Second", password_hash=hash_password("password1234"), role="doctor")
    db_session.add(second_doc_user)
    db_session.flush()
    second_doc = DoctorProfile(user_id=second_doc_user.id, specialty_id=seeded["doctor"].specialty_id, bio="", consultation_minutes=30)
    db_session.add(second_doc)
    db_session.flush()
    db_session.add(WeeklyAvailabilityRule(doctor_id=second_doc.id, weekday=2, start_time=time(9), end_time=time(12)))
    db_session.commit()

    day = next_wednesday()
    starts = datetime.combine(day, time(9), tzinfo=ZoneInfo("Asia/Karachi")).astimezone(UTC)
    book_appointment(db_session, seeded["patient"], seeded["doctor"].id, starts, "First")
    with pytest.raises(HTTPException) as error:
        book_appointment(db_session, seeded["patient"], second_doc.id, starts, "Overlap")
    assert error.value.status_code == 409


def test_deactivated_doctor_cannot_be_booked_or_queried_for_slots(client, db_session, seeded):
    from app.core.security import issue_token

    doctor = seeded["doctor"]
    seeded["doctor_user"].is_active = False
    db_session.commit()

    day = next_wednesday()
    slots_res = client.get(f"/api/v1/doctors/{doctor.id}/slots?day={day.isoformat()}")
    assert slots_res.status_code == 404

    patient_token = issue_token(str(seeded["patient"].id), "access", timedelta(minutes=15))
    starts = datetime.combine(day, time(9), tzinfo=ZoneInfo("Asia/Karachi")).astimezone(UTC).isoformat()
    book_res = client.post(
        "/api/v1/appointments",
        headers={"Authorization": f"Bearer {patient_token}"},
        json={"doctor_id": doctor.id, "starts_at": starts, "reason": "Test"},
    )
    assert book_res.status_code == 404


def test_idempotency_key_replays_booking_and_rejects_mismatched_payload(client, seeded):
    from app.core.security import issue_token

    patient_token = issue_token(str(seeded["patient"].id), "access", timedelta(minutes=15))
    day = next_wednesday()
    starts = datetime.combine(day, time(9), tzinfo=ZoneInfo("Asia/Karachi")).astimezone(UTC)
    headers = {"Authorization": f"Bearer {patient_token}", "Idempotency-Key": "book-req-1"}
    payload = {"doctor_id": seeded["doctor"].id, "starts_at": starts.isoformat(), "reason": "Checkup"}

    first = client.post("/api/v1/appointments", headers=headers, json=payload)
    assert first.status_code == 201

    replay = client.post("/api/v1/appointments", headers=headers, json=payload)
    assert replay.status_code == 201
    assert replay.json()["id"] == first.json()["id"]

    mismatch = client.post(
        "/api/v1/appointments",
        headers=headers,
        json={"doctor_id": seeded["doctor"].id, "starts_at": (starts + timedelta(minutes=30)).isoformat(), "reason": "Different"},
    )
    assert mismatch.status_code == 422


def test_appointment_state_machine_and_audit_events(client, db_session, seeded):
    from app.core.security import issue_token

    patient_token = issue_token(str(seeded["patient"].id), "access", timedelta(minutes=15))
    doctor_token = issue_token(str(seeded["doctor_user"].id), "access", timedelta(minutes=15))
    day = next_wednesday()
    starts = datetime.combine(day, time(9), tzinfo=ZoneInfo("Asia/Karachi")).astimezone(UTC).isoformat()

    created = client.post(
        "/api/v1/appointments",
        headers={"Authorization": f"Bearer {patient_token}"},
        json={"doctor_id": seeded["doctor"].id, "starts_at": starts, "reason": "Visit"},
    )
    assert created.status_code == 201
    appt_id = created.json()["id"]

    confirmed = client.patch(
        f"/api/v1/doctor/appointments/{appt_id}",
        headers={"Authorization": f"Bearer {doctor_token}"},
        json={"status": "confirmed"},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "confirmed"

    # The visit has to start before it can be completed.
    visit = db_session.get(Appointment, appt_id)
    visit.starts_at = datetime.now(UTC) - timedelta(minutes=40)
    visit.ends_at = datetime.now(UTC) - timedelta(minutes=10)
    db_session.commit()
    completed = client.patch(
        f"/api/v1/doctor/appointments/{appt_id}?new_status=completed",
        headers={"Authorization": f"Bearer {doctor_token}"},
    )
    assert completed.status_code == 200

    reopen = client.patch(
        f"/api/v1/doctor/appointments/{appt_id}",
        headers={"Authorization": f"Bearer {doctor_token}"},
        json={"status": "confirmed"},
    )
    assert reopen.status_code == 409

    events = client.get(f"/api/v1/appointments/{appt_id}/events", headers={"Authorization": f"Bearer {patient_token}"})
    assert events.status_code == 200
    assert [e["to_status"] for e in events.json()] == ["pending", "confirmed", "completed"]


def test_list_appointments_avoids_n_plus_one_queries(client, db_session, seeded):
    from sqlalchemy import event
    from app.core.security import issue_token

    base = datetime.now(UTC) + timedelta(days=2)
    for idx in range(25):
        s = base + timedelta(hours=idx)
        db_session.add(Appointment(doctor_id=seeded["doctor"].id, patient_id=seeded["patient"].id, starts_at=s, ends_at=s + timedelta(minutes=30), status="pending", reason=f"Visit {idx}"))
    db_session.commit()

    patient_token = issue_token(str(seeded["patient"].id), "access", timedelta(minutes=15))
    sql_count = 0

    def counter(*_args):
        nonlocal sql_count
        sql_count += 1

    engine = db_session.get_bind()
    event.listen(engine, "before_cursor_execute", counter)
    try:
        res = client.get("/api/v1/appointments?page=1&page_size=25", headers={"Authorization": f"Bearer {patient_token}"})
    finally:
        event.remove(engine, "before_cursor_execute", counter)

    assert res.status_code == 200
    assert len(res.json()) == 25
    assert res.json()[0]["doctor_name"] == "Dr. Test"
    assert sql_count <= 2


def test_naive_database_times_are_returned_as_explicit_utc():
    """SQLite returns naive datetimes; without an offset, browsers would show the wrong clinic time."""
    from app.schemas import SlotOut

    slot = SlotOut(starts_at=datetime(2030, 1, 2, 6), ends_at=datetime(2030, 1, 2, 6, 30))
    assert slot.model_dump(mode="json") == {"starts_at": "2030-01-02T06:00:00Z", "ends_at": "2030-01-02T06:30:00Z"}
