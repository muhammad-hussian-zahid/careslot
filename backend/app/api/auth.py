from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from jose import JWTError
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import decode_token, hash_password, hash_refresh_token, issue_token, verify_password
from app.dependencies import get_current_user
from app.models import RefreshToken, User
from app.schemas import LoginInput, RefreshInput, TokenPair, UserCreate, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])
limiter = Limiter(key_func=get_remote_address)


def make_token_pair(user: User) -> TokenPair:
    access = issue_token(str(user.id), "access", timedelta(minutes=settings.access_token_minutes))
    refresh = issue_token(str(user.id), "refresh", timedelta(days=settings.refresh_token_days))
    return TokenPair(access_token=access, refresh_token=refresh, user=UserOut.model_validate(user))


def _prune_stale_refresh_tokens(db: Session, user_id: int, now: datetime) -> None:
    cutoff = now - timedelta(days=7)
    db.execute(
        delete(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.expires_at < cutoff)
        .execution_options(synchronize_session=False)
    )


@router.post("/register", response_model=TokenPair, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
def register(request: Request, payload: UserCreate, db: Session = Depends(get_db)) -> TokenPair:
    full_name = payload.full_name.strip()
    if len(full_name) < 2:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Full name must contain at least 2 non-space characters")
    user = User(email=payload.email.lower(), full_name=full_name, password_hash=hash_password(payload.password), role="patient")
    db.add(user)
    try:
        db.flush()
        pair = make_token_pair(user)
        db.add(RefreshToken(user_id=user.id, token_hash=hash_refresh_token(pair.refresh_token), expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_days)))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists") from exc
    return pair


@router.post("/login", response_model=TokenPair)
@limiter.limit("10/minute")
def login(request: Request, payload: LoginInput, db: Session = Depends(get_db)) -> TokenPair:
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    now = datetime.now(UTC)
    _prune_stale_refresh_tokens(db, user.id, now)
    pair = make_token_pair(user)
    db.add(RefreshToken(user_id=user.id, token_hash=hash_refresh_token(pair.refresh_token), expires_at=now + timedelta(days=settings.refresh_token_days)))
    db.commit()
    return pair


@router.post("/refresh", response_model=TokenPair)
@limiter.limit("20/minute")
def refresh(request: Request, payload: RefreshInput, db: Session = Depends(get_db)) -> TokenPair:
    refresh_token = payload.refresh_token
    try:
        decoded = decode_token(refresh_token, "refresh")
        user_id = int(decoded["sub"])
    except (JWTError, KeyError, ValueError) as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token") from exc
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(refresh_token)))
    now = datetime.now(UTC)
    if stored is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token has expired or been revoked")
    if stored.revoked_at is not None:
        # Refresh token reuse detected: revoke all active sessions for this user.
        db.query(RefreshToken).filter(RefreshToken.user_id == stored.user_id, RefreshToken.revoked_at.is_(None)).update({RefreshToken.revoked_at: now})
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token has expired or been revoked")
    expires_at = stored.expires_at.replace(tzinfo=UTC) if stored.expires_at.tzinfo is None else stored.expires_at
    if expires_at <= now:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token has expired or been revoked")
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account is unavailable")
    stored.revoked_at = now
    _prune_stale_refresh_tokens(db, user.id, now)
    pair = make_token_pair(user)
    db.add(RefreshToken(user_id=user.id, token_hash=hash_refresh_token(pair.refresh_token), expires_at=now + timedelta(days=settings.refresh_token_days)))
    db.commit()
    return pair


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    now = datetime.now(UTC)
    db.query(RefreshToken).filter(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None)).update({RefreshToken.revoked_at: now})
    _prune_stale_refresh_tokens(db, user.id, now)
    db.commit()


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)) -> User:
    return user