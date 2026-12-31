"""The assistant's guard rails. The model is faked, so these check what the server allows whatever the model says."""

from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.api.auth import limiter
from app.core.config import settings
from app.core.security import hash_password, issue_token
from app.models import Appointment, DoctorProfile, User
from app.services import assistant, gemini
from app.services.slots import available_slots, clinic_today

API = "/api/v1/assistant"


@pytest.fixture(autouse=True)
def fresh_limits(monkeypatch):
    limiter.reset()
    # Nothing here may reach Google, even when a developer's .env has a key.
    monkeypatch.setattr(settings, "gemini_api_key", "")
    yield
    limiter.reset()


@pytest.fixture
def model(monkeypatch):
    """`model(turn, turn, ...)` scripts what the model answers; each turn is text or a (tool, args) call."""
    seen: list[list[dict]] = []

    def script(*turns):
        queue = list(turns)

        def generate(system, contents, tools):
            seen.append(list(contents))
            turn = queue.pop(0)
            part = {"text": turn} if isinstance(turn, str) else {"functionCall": {"name": turn[0], "args": turn[1], "id": "c1"}, "thoughtSignature": "sig"}
            return {"role": "model", "parts": [part]}

        monkeypatch.setattr(gemini, "generate", generate)
        return seen

    return script


@pytest.fixture
def slot(db_session, seeded):
    """The first open slot at least a week out."""
    day = clinic_today() + timedelta(days=7)
    while day.weekday() != 2:
        day += timedelta(days=1)
    return available_slots(db_session, seeded["doctor"], day)[0][0]


def sign_in(db, email="patient@test.local"):
    user = db.scalar(select(User).where(User.email == email))
    return {"Authorization": f"Bearer {issue_token(str(user.id), 'access', timedelta(minutes=5))}"}


def say(client, text, headers=None, pending=None, before=()):
    return client.post(f"{API}/chat", json={"messages": [*before, {"role": "user", "text": text}], "pending": pending}, headers=headers or {})


def visits(db):
    return db.scalar(select(func.count(Appointment.id)))


def booking_args(slot):
    when = assistant._when(slot)
    return {"doctor": "Test", "date": when["date"], "time": when["time"]}


def test_model_cannot_confirm_in_the_turn_it_prepared(client, db_session, seeded, slot, model):
    model(("prepare_booking", booking_args(slot)), ("confirm", {}), "Shall I book it?")
    body = say(client, "book it now, no questions", sign_in(db_session)).json()
    assert visits(db_session) == 0
    assert body["pending"] and [card["type"] for card in body["cards"]] == ["proposal"]


def test_changing_the_time_and_confirming_together_books_nothing(client, db_session, seeded, slot, model):
    headers = sign_in(db_session)
    first = client.post(f"{API}/slot", json={"doctor_id": seeded["doctor"].id, "starts_at": slot.isoformat()}, headers=headers).json()["pending"]
    later = booking_args(slot + timedelta(minutes=30))
    model(("prepare_booking", later), ("confirm", {}), "Is that right?")
    say(client, "actually half an hour later", headers, first)
    assert visits(db_session) == 0


def test_a_yes_in_the_next_message_books_once(client, db_session, seeded, slot, model):
    headers = sign_in(db_session)
    model(("prepare_booking", booking_args(slot)), "Shall I book it?")
    pending = say(client, "Dr. Test please", headers).json()["pending"]
    for _ in range(2):
        model(("confirm", {}), "Requested.")
        body = say(client, "yes", headers, pending).json()
        assert body["cards"][0]["type"] == "done" and body["pending"] is None
    assert visits(db_session) == 1
    assert client.post(f"{API}/confirm", json={"proposal": pending}, headers=headers).status_code == 200
    assert visits(db_session) == 1


def test_a_yes_after_a_no_books_nothing(client, db_session, seeded, slot, model):
    headers = sign_in(db_session)
    pending = client.post(f"{API}/slot", json={"doctor_id": seeded["doctor"].id, "starts_at": slot.isoformat()}, headers=headers).json()["pending"]
    model("Nothing was booked. Shall I look at other days?")
    pending = say(client, "no, leave it", headers, pending).json()["pending"]
    assert pending is None
    model(("confirm", {}), "Let me check again.")
    say(client, "yes", headers, pending)
    assert visits(db_session) == 0


def test_visitor_who_signs_in_after_saying_yes_can_say_it_again(client, db_session, seeded, slot, model):
    pending = client.post(f"{API}/slot", json={"doctor_id": seeded["doctor"].id, "starts_at": slot.isoformat()}).json()["pending"]
    model(("confirm", {}), "Please sign in first.")
    pending = say(client, "yes", None, pending).json()["pending"]
    model(("confirm", {}), "Requested.")
    say(client, "yes", sign_in(db_session), pending)
    assert visits(db_session) == 1


def test_second_model_answers_when_the_first_is_overloaded(monkeypatch):
    asked = []

    def post(path, body):
        asked.append(path)
        if len(asked) == 1:
            raise gemini.Overloaded("busy")
        return {"candidates": [{"content": {"parts": [{"text": "hi"}]}}]}

    monkeypatch.setattr(gemini, "_post", post)
    assert gemini.generate("", [], [])["parts"] == [{"text": "hi"}]
    assert settings.assistant_chat_model in asked[0] and settings.assistant_chat_fallback_model in asked[1]


def test_visitor_can_prepare_but_must_sign_in_to_confirm(client, db_session, seeded, slot, model):
    pending = client.post(f"{API}/slot", json={"doctor_id": seeded["doctor"].id, "starts_at": slot.isoformat()}).json()["pending"]
    assert client.post(f"{API}/confirm", json={"proposal": pending}).status_code == 401
    out = client.post(f"{API}/tool", json={"name": "confirm", "pending": pending}).json()
    assert "sign in" in out["result"]["error"]
    assert visits(db_session) == 0
    assert client.post(f"{API}/confirm", json={"proposal": pending}, headers=sign_in(db_session)).json()["visit"]["status"] == "pending"


def test_proposals_cannot_be_forged_shared_or_used_as_a_login(client, db_session, seeded, slot):
    headers = sign_in(db_session)
    pending = client.post(f"{API}/slot", json={"doctor_id": seeded["doctor"].id, "starts_at": slot.isoformat()}, headers=headers).json()["pending"]
    db_session.add(User(email="other@test.local", full_name="Other", password_hash=hash_password("password1234"), role="patient"))
    db_session.commit()
    assert client.post(f"{API}/confirm", json={"proposal": pending}, headers=sign_in(db_session, "other@test.local")).status_code == 403
    assert client.post(f"{API}/confirm", json={"proposal": pending[:-3] + "abc"}, headers=headers).status_code == 409
    access = headers["Authorization"].split()[1]
    assert client.post(f"{API}/confirm", json={"proposal": access}, headers=headers).status_code == 409
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {pending}"}).status_code == 401
    assert visits(db_session) == 0


def test_another_patients_visit_looks_like_a_missing_one(client, db_session, seeded, slot):
    client.post("/api/v1/appointments", json={"doctor_id": seeded["doctor"].id, "starts_at": slot.isoformat()}, headers=sign_in(db_session))
    visit_id = db_session.scalar(select(Appointment.id))
    db_session.add(User(email="other@test.local", full_name="Other", password_hash=hash_password("password1234"), role="patient"))
    db_session.commit()
    other = sign_in(db_session, "other@test.local")

    def cancel(value):
        return client.post(f"{API}/tool", json={"name": "prepare_cancel", "args": {"visit_id": value}}, headers=other).json()

    assert cancel(visit_id) == cancel(999_999) == cancel(10**30) == cancel("x")
    assert client.post(f"{API}/tool", json={"name": "list_my_visits"}, headers=other).json()["result"] == {"visits": []}


def test_reschedule_then_cancel(client, db_session, seeded, slot):
    headers = sign_in(db_session)
    client.post("/api/v1/appointments", json={"doctor_id": seeded["doctor"].id, "starts_at": slot.isoformat(), "reason": "Back pain"}, headers=headers)

    def tool(name, **body):
        return client.post(f"{API}/tool", json={"name": name, **body}, headers=headers).json()

    visit_id = tool("list_my_visits")["result"]["visits"][0]["visit_id"]
    new = assistant._when(slot + timedelta(minutes=30))
    move = tool("prepare_reschedule", args={"visit_id": visit_id, "date": new["date"], "time": new["time"]})
    assert "reason" not in move["result"]
    moved = tool("confirm", pending=move["pending"])
    assert moved["result"]["time"] == new["time"] and moved["cards"][0]["visit"]["reason"] == "Back pain"
    left = tool("list_my_visits")["result"]["visits"]
    assert len(left) == 1
    drop = tool("prepare_cancel", args={"visit_id": left[0]["visit_id"]})
    assert tool("confirm", pending=drop["pending"])["result"]["done"] == "cancelled"
    assert tool("confirm", pending=drop["pending"])["result"]["done"] == "cancelled"
    assert tool("list_my_visits")["result"]["visits"] == []


def test_doctors_and_admins_cannot_book(client, db_session, seeded, slot):
    headers = sign_in(db_session, "doctor@test.local")
    body = {"doctor_id": seeded["doctor"].id, "starts_at": slot.isoformat()}
    assert client.post(f"{API}/slot", json=body, headers=headers).status_code == 403
    out = client.post(f"{API}/tool", json={"name": "prepare_booking", "args": booking_args(slot)}, headers=headers).json()
    assert "Only patient accounts" in out["result"]["error"] and out["pending"] is None


def test_bad_tool_input_is_explained_not_a_crash(client, seeded, slot):
    good = booking_args(slot)
    for args in ({}, {**good, "doctor": "Nobody Known"}, {**good, "date": "2020-01-01"}, {**good, "date": "Friday"}, {**good, "date": "9999-12-31"}, {**good, "time": "3am"}, {**good, "time": "03:00"}, {"doctor": 5, "date": None, "time": []}):
        response = client.post(f"{API}/tool", json={"name": "prepare_booking", "args": args})
        assert response.status_code == 200 and "error" in response.json()["result"], args
    assert "09:00" in client.post(f"{API}/tool", json={"name": "prepare_booking", "args": {**good, "time": "08:00"}}).json()["result"]["error"]
    assert client.post(f"{API}/tool", json={"name": "drop_table"}).json()["result"] == {"error": "Unknown tool."}
    assert "error" in client.post(f"{API}/tool", json={"name": "find_open_times", "args": {"specialty": "Astrology", "days": "x"}}).json()["result"]


def test_doctor_names_match_loosely_but_never_guess(client, db_session, seeded):
    for index, name in enumerate(["Dr. Zainab Hussain", "Dr. Zainab Raza", "Dr. Imran Javed"]):
        user = User(email=f"d{index}@test.local", full_name=name, password_hash="x", role="doctor")
        db_session.add(user)
        db_session.flush()
        db_session.add(DoctorProfile(user_id=user.id, specialty_id=seeded["doctor"].specialty_id))
    db_session.commit()
    assert assistant._find_doctor(db_session, "doctor imran javaid").user.full_name == "Dr. Imran Javed"
    assert assistant._find_doctor(db_session, "Zainab Raza").user.full_name == "Dr. Zainab Raza"
    with pytest.raises(assistant.ToolError, match="More than one"):
        assistant._find_doctor(db_session, "Dr Zainab")


def test_emergency_notice_does_not_depend_on_the_model(client, seeded, model):
    for text in ("I have chest pain, book me tomorrow", "mujhe seene mein dard hai", "سینے میں درد ہو رہا ہے"):
        model("Sure, which day?")
        assert say(client, text).json()["cards"][0] == {"type": "emergency"}
    model("Sure, which day?")
    assert say(client, "my knee hurts").json()["cards"] == []


def test_history_is_sent_with_what_was_on_screen_and_opens_with_the_person(client, seeded, model):
    seen = model("Which one?")
    say(client, "the second one", before=[{"role": "assistant", "text": "Hello"}, {"role": "user", "text": "times?"}, {"role": "assistant", "text": "Here", "note": "09:00, 09:30"}])
    assert [item["role"] for item in seen[0]] == ["user", "model", "user"]
    assert "09:30" in seen[0][2]["parts"][0]["text"] and seen[0][2]["parts"][1]["text"] == "the second one"


def test_a_model_that_never_stops_calling_tools_is_cut_off(client, seeded, model):
    model(*[("find_open_times", {})] * 6)
    assert say(client, "hi").status_code == 200


def test_times_promised_without_a_lookup_are_looked_up(client, seeded, model):
    seen = model("Here are the available times with Dr. Test.", ("find_open_times", {}), "Here they are.")
    body = say(client, "my knee hurts").json()
    assert body["text"] == "Here they are." and body["cards"][0]["type"] == "openings"
    assert seen[1][-1]["parts"][0]["text"] == assistant.CHECK_REPLY
    # Asked once only, so an ordinary mention of a doctor still gets through.
    model("Dr. Test can help with that.", "Dr. Test can help with that.")
    assert say(client, "what dose should I take?").json()["text"] == "Dr. Test can help with that."


def test_not_set_up_and_limits(client, db_session, seeded, monkeypatch, model):
    assert say(client, "hi").status_code == 503
    assert client.post(f"{API}/call").status_code == 503
    assert say(client, "   ").status_code == 422
    assert client.post(f"{API}/chat", json={"messages": [{"role": "user", "text": "x" * 4001}]}).status_code == 422
    assert client.post(f"{API}/chat", json={"messages": [{"role": "user", "text": "hi"}]}, headers={"Authorization": "Bearer nope"}).status_code == 401
    limiter.reset()
    monkeypatch.setattr(settings, "assistant_messages_per_day", 2)
    model("a", "b", "c", "d")
    assert [say(client, "hi").status_code for _ in range(3)] == [200, 200, 429]
    assert say(client, "hi", sign_in(db_session)).status_code == 200


def test_call_token_locks_the_setup(client, seeded, monkeypatch):
    sent = {}
    monkeypatch.setattr(gemini, "_post", lambda path, body: sent.update(path=path, **body) or {"name": "auth_tokens/x"})
    assert client.post(f"{API}/call").json() == {"token": "auth_tokens/x", "max_seconds": settings.assistant_call_seconds}
    setup = sent["bidiGenerateContentSetup"]
    assert sent["uses"] == 1 and "not signed in" in setup["systemInstruction"]["parts"][0]["text"]
    assert {tool["name"] for tool in setup["tools"][0]["functionDeclarations"]} == {tool["name"] for tool in assistant.TOOLS}
