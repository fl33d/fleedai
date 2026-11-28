from __future__ import annotations

from typing import Any

import httpx
from openai import AsyncOpenAI

from .config import settings


class GatewayNotConfigured(RuntimeError):
    pass


class GatewayError(RuntimeError):
    pass


def gateway_ready() -> bool:
    return bool(settings.gateway_api_key.strip() and settings.gateway_base_url.strip())


def _client() -> AsyncOpenAI:
    if not gateway_ready():
        raise GatewayNotConfigured(
            "Connect an OpenAI-compatible gateway first. FleedAI is not configured with a gateway key yet."
        )
    return AsyncOpenAI(
        base_url=settings.gateway_base_url.rstrip("/"),
        api_key=settings.gateway_api_key,
        timeout=90.0,
        max_retries=1,
    )


async def list_ready_models() -> list[dict[str, Any]]:
    if not gateway_ready():
        return []
    url = settings.gateway_base_url.rstrip("/") + "/models"
    headers = {"Authorization": f"Bearer {settings.gateway_api_key}"}
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(url, params={"execution_status": "ready"}, headers=headers)
            response.raise_for_status()
            body = response.json()
        return body.get("data", []) if isinstance(body, dict) else []
    except (httpx.HTTPError, ValueError) as error:
        raise GatewayError(f"The model gateway could not be reached: {error}") from error


async def complete(
    *,
    model: str,
    system: str,
    user: str,
    max_tokens: int = 1800,
) -> dict[str, Any]:
    client = _client()
    try:
        response = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            max_tokens=max_tokens,
        )
        choice = response.choices[0]
        text = choice.message.content or ""
        if not isinstance(text, str):
            text = str(text)
        usage = response.usage
        routed_model = response.model or model
        try:
            headers = response._response.headers
            routed_model = headers.get("x-routed-via") or routed_model
        except Exception:
            pass
        return {
            "content": text,
            "model": routed_model,
            "usage": {
                "prompt_tokens": getattr(usage, "prompt_tokens", 0) if usage else 0,
                "completion_tokens": getattr(usage, "completion_tokens", 0) if usage else 0,
                "total_tokens": getattr(usage, "total_tokens", 0) if usage else 0,
            },
            "finish_reason": choice.finish_reason,
        }
    except GatewayNotConfigured:
        raise
    except Exception as error:
        message = str(error)
        # Avoid echoing request headers or credentials in returned error text.
        if settings.gateway_api_key:
            message = message.replace(settings.gateway_api_key, "[redacted]")
        raise GatewayError(f"Gateway request failed: {message[:500]}") from error
    finally:
        try:
            await client.close()
        except Exception:
            pass
