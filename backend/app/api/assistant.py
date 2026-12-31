from datetime import datetime
import json
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials
from jose import JWTError
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy.orm import Session

from app.api.auth import client_ip, limiter
from app.core.config import settings
from app.core.database import get_db
from app.core.security import decode_token
from app.dependencies import bearer, get_current_user, require_roles
from app.models import User
from app.schemas import AppointmentOut
from app.services import gemini
from app.services.assistant import CHECK_REPLY, EMERGENCY, TOOLS, ToolResult, carry_out, instructions, needs_lookup, propose_slot, run_tool

router = APIRouter(prefix="/assistant", tags=["assistant"])
MAX_TOOL_ROUNDS = 6
Proposal = Annotated[str, StringConstraints(max_length=4000)]


def optional_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)) -> User | None:
    """No token means a visitor. A bad token is still refused, so the web app knows to refresh the session."""
    return None if credentials is None else get_current_user(credentials, db)


def usage_key(request: Request) -> str:
    """Count usage per account when signed in, so patients behind one address don't use up each other's allowance."""
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme.lower() == "bearer":
        try:
            return f"user:{decode_token(token, 'access')['sub']}"
        except (JWTError, KeyError):
            pass
    return client_ip(request)


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=4000)
    # What the cards under an assistant message showed, so "the second one" still makes sense next turn.
    note: str = Field(default="", max_length=6000)


class ChatInput(BaseModel):
    messages: list[ChatTurn] = Field(min_length=1, max_length=24)
    pending: Proposal | None = None


class AssistantReply(BaseModel):
    text: str = ""
    note: str = ""
    cards: list[dict[str, Any]] = []
    pending: str | None = None


class SlotChoice(BaseModel):
    doctor_id: int
    starts_at: datetime


class ConfirmInput(BaseModel):
    proposal: Proposal


class ConfirmOut(BaseModel):
    action: Literal["book", "reschedule", "cancel"]
    visit: AppointmentOut


class ToolInput(BaseModel):
    name: str = Field(max_length=64)
    args: dict[str, Any] = {}
    pending: Proposal | None = None


class ToolOut(BaseModel):
    result: dict[str, Any]
    cards: list[dict[str, Any]] = []
    pending: str | None = None


class CallOut(BaseModel):
    token: str
    max_seconds: int


def _note(results: list[ToolResult]) -> str:
    return "\n".join(json.dumps(result.data, ensure_ascii=False) for result in results if result.cards)[:6000]


def _contents(messages: list[ChatTurn]) -> list[dict[str, Any]]:
    contents: list[dict[str, Any]] = []
    note = ""
    for message in messages:
        if message.role == "assistant":
            # A conversation must open with the person, not with our greeting.
            if contents and message.text:
                contents.append({"role": "model", "parts": [{"text": message.text}]})
            note = message.note
            continue
        parts = [{"text": f"[Shown on the patient's screen: {note}]"}] if note else []
        contents.append({"role": "user", "parts": [*parts, {"text": message.text}]})
        note = ""
    return contents


@router.post("/chat", response_model=AssistantReply)
@limiter.limit("15/minute", key_func=usage_key)
@limiter.limit(lambda: f"{settings.assistant_messages_per_day}/day", key_func=usage_key)
def chat(request: Request, payload: ChatInput, user: User | None = Depends(optional_user), db: Session = Depends(get_db)) -> AssistantReply:
    last = payload.messages[-1]
    if last.role != "user" or not last.text.strip():
        raise HTTPException(422, "Type a message first")
    system = instructions(db, user, voice=False)
    contents = _contents(payload.messages)
    results: list[ToolResult] = []
    # A typed "yes" only counts in the message right after the proposal. Otherwise a "no" followed later by an
    # unrelated "yes" could book it. The confirm button on the card keeps working.
    agreed = payload.pending
    pending: str | None = None
    text = ""
    checked = False
    for _ in range(MAX_TOOL_ROUNDS):
        # Hand the database connection back while the model thinks.
        db.commit()
        content = gemini.generate(system, contents, TOOLS)
        text = "".join(part.get("text", "") for part in content["parts"] if not part.get("thought")).strip() or text
        calls = [part["functionCall"] for part in content["parts"] if "functionCall" in part]
        if not calls:
            if results or checked or not needs_lookup(text):
                break
            checked = True
            contents += [content, {"role": "user", "parts": [{"text": CHECK_REPLY}]}]
            continue
        responses = []
        for call in calls:
            result = run_tool(db, user, call.get("name", ""), call.get("args") or {}, agreed)
            results.append(result)
            if result.pending:
                # Prepared in this same turn, so the patient hasn't seen it yet: it can't be confirmed until their next message.
                pending, agreed = result.pending, None
            elif call.get("name") == "confirm" and agreed is not None:
                # Still waiting for the visitor to sign in: their next "yes" should work.
                pending, agreed = (agreed if user is None else None), None
            response = {"name": call.get("name", ""), "response": result.data}
            responses.append({"functionResponse": {**response, **({"id": call["id"]} if call.get("id") else {})}})
        contents += [content, {"role": "user", "parts": responses}]
    cards = _latest_cards(results)
    if EMERGENCY.search(last.text) and not any(card["type"] == "emergency" for card in cards):
        cards.insert(0, {"type": "emergency"})
    if not text:
        text = "Here is what I found." if cards else "Sorry, I didn't get that. Could you say it another way?"
    return AssistantReply(text=text, note=_note(results), cards=cards, pending=pending)


def _latest_cards(results: list[ToolResult]) -> list[dict[str, Any]]:
    """Keep the last card of each kind; an earlier search or proposal was replaced by the later one."""
    latest: dict[str, dict[str, Any]] = {}
    for result in results:
        for card in result.cards:
            latest.pop(card["type"], None)
            latest[card["type"]] = card
    # Once a time is being confirmed, the list it came from is noise.
    if "proposal" in latest or "done" in latest:
        latest.pop("openings", None)
    return list(latest.values())


@router.post("/slot", response_model=AssistantReply)
@limiter.limit("60/minute", key_func=usage_key)
def choose_slot(request: Request, payload: SlotChoice, user: User | None = Depends(optional_user), db: Session = Depends(get_db)) -> AssistantReply:
    """A time button on a card: prepares the booking directly, without spending a model turn."""
    if user is not None and user.role != "patient":
        raise HTTPException(403, "Only patient accounts can book visits")
    result = propose_slot(db, user, payload.doctor_id, payload.starts_at)
    return AssistantReply(note=_note([result]), cards=result.cards, pending=result.pending)


@router.post("/confirm", response_model=ConfirmOut)
def confirm(payload: ConfirmInput, user: User = Depends(require_roles("patient")), db: Session = Depends(get_db)) -> ConfirmOut:
    action, visit = carry_out(db, user, payload.proposal)
    return ConfirmOut(action=action, visit=AppointmentOut.model_validate(visit))


@router.post("/call", response_model=CallOut)
@limiter.limit("5/minute", key_func=usage_key)
@limiter.limit(lambda: f"{settings.assistant_calls_per_day}/day", key_func=usage_key)
def start_call(request: Request, user: User | None = Depends(optional_user), db: Session = Depends(get_db)) -> CallOut:
    system = instructions(db, user, voice=True)
    db.commit()
    return CallOut(token=gemini.create_call_token(system, TOOLS), max_seconds=settings.assistant_call_seconds)


@router.post("/tool", response_model=ToolOut)
@limiter.limit("60/minute", key_func=usage_key)
def call_tool(request: Request, payload: ToolInput, user: User | None = Depends(optional_user), db: Session = Depends(get_db)) -> ToolOut:
    """Runs a tool the voice agent asked for. The browser relays it, so it gets exactly the patient's own rights."""
    result = run_tool(db, user, payload.name, payload.args, payload.pending)
    return ToolOut(result=result.data, cards=result.cards, pending=result.pending)
