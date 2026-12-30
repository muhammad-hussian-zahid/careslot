"""Regression tests for input that used to crash the API or corrupt a schedule."""
from datetime import UTC, date, datetime, timedelta

import pytest

from app.core.security import hash_password, issue_token
from app.models import Appointment, IdempotencyRecord, TimeOff, User


def auth(user) -> dict[str, str]:
    return {"Authorization": f"Bearer {issue_token(str(user.id), 'access', timedelta(minutes=15))}"}


def add_visit(db, seeded, *, starts_in: timedelta, status: str = "confirmed") -> Appointment:
    start = datetime.now(UTC) + starts_in
    visit = Appointment(
        doctor_id=seeded["doctor"].id,
        patient_id=seeded["patient"].id,
        starts_at=start,
        ends_at=start + timedelta(minutes=30),
        status=status,
    )
    db.add(visit)
    db.commit()
    return visit


@pytest.fixture
def admin(db_session):
    user = User(email="admin@test.local", full_name="Admin", password_hash=hash_password("password1234"), role="admin")
    db_session.add(user)
    db_session.commit()
    return user


@pytest.mark.parametrize("path", ["slots?day=9999-12-31", "availability-range?start_day=9999-12-28&days=7"])
def test_far_future_days_are_rejected_not_crashed(client, seeded, path):
    assert client.get(f"/api/v1/doctors/{seeded['doctor'].id}/{path}").status_code == 422


def test_booking_a_far_future_time_is_rejected(client, seeded):
    response = client.post(
        "/api/v1/appointments",
        headers=auth(seeded["patient"]),
        json={"doctor_id": seeded["doctor"].id, "starts_at": "9999-12-31T23:30:00Z"},
    )
    assert response.status_code == 422


def test_time_off_note_is_limited_to_the_column_width(client, seeded):
    start = datetime.now(UTC) + timedelta(days=1)
    response = client.post(
        "/api/v1/doctor/time-off",
        headers=auth(seeded["doctor_user"]),
        json={"starts_at": start.isoformat(), "ends_at": (start + timedelta(hours=1)).isoformat(), "reason": "x" * 251},
    )
    assert response.status_code == 422


def test_time_off_reports_visits_it_overlaps(client, db_session, seeded):
    visit = add_visit(db_session, seeded, starts_in=timedelta(days=1))
    response = client.post(
        "/api/v1/doctor/time-off",
        headers=auth(seeded["doctor_user"]),
        json={
            "starts_at": visit.starts_at.isoformat(),
            "ends_at": (visit.starts_at + timedelta(hours=2)).isoformat(),
        },
    )
    assert response.status_code == 201
    assert response.json()["overlapping_visits"] == 1


def test_availability_times_with_an_offset_are_rejected(client, seeded):
    response = client.put(
        "/api/v1/doctor/availability",
        headers=auth(seeded["doctor_user"]),
        json=[{"weekday": 0, "start_time": "09:00:00Z", "end_time": "12:00:00"}],
    )
    assert response.status_code == 422


@pytest.mark.parametrize("status", ["completed", "no_show"])
def test_a_visit_cannot_be_closed_before_it_starts(client, db_session, seeded, status):
    visit = add_visit(db_session, seeded, starts_in=timedelta(days=1))
    url = f"/api/v1/doctor/appointments/{visit.id}"
    headers = auth(seeded["doctor_user"])
    assert client.patch(url, headers=headers, json={"status": status}).status_code == 409

    started = add_visit(db_session, seeded, starts_in=timedelta(minutes=-10))
    assert client.patch(f"/api/v1/doctor/appointments/{started.id}", headers=headers, json={"status": status}).status_code == 200


def test_doctor_with_upcoming_visits_cannot_be_deactivated(client, db_session, seeded, admin):
    visit = add_visit(db_session, seeded, starts_in=timedelta(days=1))
    url = f"/api/v1/admin/doctors/{seeded['doctor'].id}"
    assert client.delete(url, headers=auth(admin)).status_code == 409
    visit.status = "cancelled"
    db_session.commit()
    assert client.delete(url, headers=auth(admin)).status_code == 204


def test_visit_list_filters_by_date_and_orders_soonest_first(client, db_session, seeded, admin):
    past = add_visit(db_session, seeded, starts_in=timedelta(days=-2))
    later = add_visit(db_session, seeded, starts_in=timedelta(days=5))
    soon = add_visit(db_session, seeded, starts_in=timedelta(days=1))
    now = datetime.now(UTC).isoformat()
    for url, user in (("/api/v1/appointments", seeded["patient"]), ("/api/v1/appointments/admin/all", admin)):
        upcoming = client.get(url, headers=auth(user), params={"starts_from": now, "order": "asc"}).json()
        assert [item["id"] for item in upcoming] == [soon.id, later.id]
        earlier = client.get(url, headers=auth(user), params={"starts_before": now}).json()
        assert [item["id"] for item in earlier] == [past.id]


def test_unknown_status_filter_is_rejected(client, seeded):
    assert client.get("/api/v1/appointments?status=nonsense", headers=auth(seeded["patient"])).status_code == 422


def test_search_treats_wildcards_literally(client, seeded):
    assert client.get("/api/v1/doctors", params={"search": "%"}).json() == []
    assert client.get("/api/v1/doctors", params={"search": "_"}).json() == []


def test_bulk_openings_match_the_single_doctor_endpoint(client, db_session, seeded):
    doctor_id = seeded["doctor"].id
    db_session.add(TimeOff(doctor_id=doctor_id, starts_at=datetime.now(UTC), ends_at=datetime.now(UTC) + timedelta(days=2)))
    db_session.commit()
    single = client.get(f"/api/v1/doctors/{doctor_id}/availability-range?days=14").json()
    bulk = client.get("/api/v1/doctors/openings", params={"ids": [doctor_id, 999], "days": 14}).json()
    assert bulk == [{"doctor_id": doctor_id, "days": single}]
    assert any(day["slots"] for day in single)


def test_expired_idempotency_records_are_pruned(client, db_session, seeded):
    db_session.add(
        IdempotencyRecord(
            user_id=seeded["patient"].id, scope="appointments:create", key="old", request_hash="x",
            expires_at=datetime.now(UTC) - timedelta(days=1),
        )
    )
    db_session.commit()
    day = date.today() + timedelta(days=(2 - date.today().weekday()) % 7 + 7)
    slot = client.get(f"/api/v1/doctors/{seeded['doctor'].id}/slots?day={day}").json()[0]
    response = client.post(
        "/api/v1/appointments",
        headers={**auth(seeded["patient"]), "Idempotency-Key": "new"},
        json={"doctor_id": seeded["doctor"].id, "starts_at": slot["starts_at"]},
    )
    assert response.status_code == 201
    assert [record.key for record in db_session.query(IdempotencyRecord).all()] == ["new"]
