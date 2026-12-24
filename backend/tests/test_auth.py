def test_patient_register_login_and_refresh_rotation(client):
    registered = client.post("/api/v1/auth/register", json={"email": "new@example.com", "full_name": "New Patient", "password": "long-password-1"})
    assert registered.status_code == 201
    first = registered.json()
    assert first["user"]["role"] == "patient"

    login = client.post("/api/v1/auth/login", json={"email": "new@example.com", "password": "long-password-1"})
    assert login.status_code == 200
    pair = login.json()
    rotated = client.post("/api/v1/auth/refresh", json={"refresh_token": pair["refresh_token"]})
    assert rotated.status_code == 200
    assert rotated.json()["refresh_token"] != pair["refresh_token"]
    rejected = client.post("/api/v1/auth/refresh", json={"refresh_token": pair["refresh_token"]})
    assert rejected.status_code == 401


def test_invalid_login_is_rejected(client):
    response = client.post("/api/v1/auth/login", json={"email": "missing@example.com", "password": "wrong"})
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "http_error"


def test_reserved_test_domain_is_rejected_but_dev_domain_is_valid(client):
    reserved = client.post("/api/v1/auth/login", json={"email": "admin@careslot.test", "password": "anything"})
    accepted_domain = client.post("/api/v1/auth/login", json={"email": "admin@careslot.dev", "password": "anything"})

    assert reserved.status_code == 422
    assert accepted_domain.status_code == 401


def _rotate_once(client, email):
    client.post("/api/v1/auth/register", json={"email": email, "full_name": "Reuse Patient", "password": "long-password-1"})
    login = client.post("/api/v1/auth/login", json={"email": email, "password": "long-password-1"})
    token_1 = login.json()["refresh_token"]
    rotated = client.post("/api/v1/auth/refresh", json={"refresh_token": token_1})
    assert rotated.status_code == 200
    return token_1, rotated.json()["refresh_token"]


def test_refresh_token_reuse_revokes_all_user_sessions(client, db_session):
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import update

    from app.core.security import hash_refresh_token
    from app.models import RefreshToken

    token_1, token_2 = _rotate_once(client, "reuse@example.com")
    # Age the rotation past the concurrent-refresh grace window.
    db_session.execute(
        update(RefreshToken)
        .where(RefreshToken.token_hash == hash_refresh_token(token_1))
        .values(revoked_at=datetime.now(UTC) - timedelta(minutes=5))
    )
    db_session.commit()

    # Replaying old token_1 triggers reuse detection and revokes token_2 as well.
    reuse = client.post("/api/v1/auth/refresh", json={"refresh_token": token_1})
    assert reuse.status_code == 401

    compromised_chain = client.post("/api/v1/auth/refresh", json={"refresh_token": token_2})
    assert compromised_chain.status_code == 401


def test_concurrent_refresh_within_grace_window_keeps_new_session(client):
    token_1, token_2 = _rotate_once(client, "tabs@example.com")

    # A second tab refreshing with the just-rotated token is rejected without killing the session.
    duplicate = client.post("/api/v1/auth/refresh", json={"refresh_token": token_1})
    assert duplicate.status_code == 401

    still_valid = client.post("/api/v1/auth/refresh", json={"refresh_token": token_2})
    assert still_valid.status_code == 200


def test_rate_limit_key_trusts_forwarded_ip_only_with_proxy_secret(monkeypatch):
    from starlette.requests import Request

    from app.api import auth
    from app.core.config import settings

    def make_request(headers):
        scope = {"type": "http", "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()], "client": ("10.0.0.5", 1234)}
        return Request(scope)

    spoofed = {"X-Forwarded-For": "1.2.3.4", "X-CareSlot-Proxy": "wrong"}
    monkeypatch.setattr(settings, "proxy_shared_secret", "")
    assert auth.client_ip(make_request(spoofed)) == "10.0.0.5"

    monkeypatch.setattr(settings, "proxy_shared_secret", "s3cret-value")
    assert auth.client_ip(make_request(spoofed)) == "10.0.0.5"
    assert auth.client_ip(make_request({"X-Forwarded-For": "1.2.3.4, 10.0.0.9", "X-CareSlot-Proxy": "s3cret-value"})) == "1.2.3.4"


def test_production_settings_reject_default_jwt_secret():
    import pytest
    from app.core.config import Settings

    with pytest.raises(ValueError):
        Settings(environment="production", jwt_secret="development-only-change-me")

    with pytest.raises(ValueError):
        Settings(environment="production", jwt_secret="too-short")


def test_health_endpoint_checks_database_and_sets_request_id(client):
    response = client.get("/health", headers={"X-Request-ID": "trace-123"})
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}
    assert response.headers["X-Request-ID"] == "trace-123"