"""The two calls CareSlot makes to the Gemini API: one chat turn, and a short-lived token for one voice call."""

from datetime import UTC, datetime, timedelta
import logging
from typing import Any

from fastapi import HTTPException
import httpx

from app.core.config import settings

logger = logging.getLogger("careslot.assistant")
BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
UNAVAILABLE = "The assistant can't answer right now. You can still book from Find a doctor."


class Overloaded(HTTPException):
    """Google is busy, out of quota or too slow; another model may still answer."""

    def __init__(self, message: str) -> None:
        super().__init__(503, message)


def _post(path: str, body: dict[str, Any]) -> dict[str, Any]:
    if not settings.gemini_api_key:
        raise HTTPException(503, "The assistant isn't set up yet. You can still book from Find a doctor.")
    try:
        # The key travels in a header, never in the URL, so it cannot end up in logs.
        response = httpx.post(f"{BASE_URL}/{path}", json=body, headers={"x-goog-api-key": settings.gemini_api_key}, timeout=15)
    except httpx.HTTPError as exc:
        logger.warning("Gemini request failed: %s", type(exc).__name__)
        raise Overloaded(UNAVAILABLE) from exc
    if response.status_code == 429 or response.status_code >= 500:
        logger.warning("Gemini answered %s for %s", response.status_code, path)
        raise Overloaded("The assistant is busy. Try again in a minute, or book from Find a doctor.")
    if response.status_code != 200:
        # Google's error text describes the request format, not what the patient wrote.
        logger.error("Gemini answered %s: %s", response.status_code, response.text[:300])
        raise HTTPException(503, UNAVAILABLE)
    return response.json()


def generate(system: str, contents: list[dict[str, Any]], tools: list[dict[str, Any]]) -> dict[str, Any]:
    """One model turn. Returns the model's content exactly as sent, because its thought signatures must be echoed back."""
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "tools": [{"functionDeclarations": tools}],
        "generationConfig": {"maxOutputTokens": 1024},
    }
    try:
        data = _post(f"models/{settings.assistant_chat_model}:generateContent", body)
    except Overloaded:
        if not settings.assistant_chat_fallback_model:
            raise
        data = _post(f"models/{settings.assistant_chat_fallback_model}:generateContent", body)
    candidates = data.get("candidates") or [{}]
    content = candidates[0].get("content") or {}
    return {"role": "model", "parts": content.get("parts") or []}


def create_call_token(system: str, tools: list[dict[str, Any]]) -> str:
    """A single-use token for one call. The model, instructions and tools are locked in, so the browser cannot change them."""
    now = datetime.now(UTC)

    def stamp(seconds: int) -> str:
        return (now + timedelta(seconds=seconds)).strftime("%Y-%m-%dT%H:%M:%SZ")

    data = _post(
        "auth_tokens",
        {
            "uses": 1,
            "newSessionExpireTime": stamp(60),
            # The browser ends the call at the limit; this ends it even if the browser does not.
            "expireTime": stamp(settings.assistant_call_seconds + 45),
            "bidiGenerateContentSetup": {
                "model": f"models/{settings.assistant_voice_model}",
                "generationConfig": {
                    "responseModalities": ["AUDIO"],
                    "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": settings.assistant_voice_name}}},
                },
                "systemInstruction": {"parts": [{"text": system}]},
                # Blocking: the agent waits for the clinic's answer instead of guessing one.
                "tools": [{"functionDeclarations": [{**tool, "behavior": "BLOCKING"} for tool in tools]}],
                # Without this, spoken Urdu is often captioned in Hindi script.
                "inputAudioTranscription": {"languageCodes": ["en-US", "ur-PK"]},
                "outputAudioTranscription": {},
            },
        },
    )
    return str(data["name"])
