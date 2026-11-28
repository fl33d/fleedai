from __future__ import annotations

from typing import Any

import httpx

from .config import settings


async def search_web(query: str, limit: int = 5) -> list[dict[str, Any]]:
    base = settings.searxng_url.strip().rstrip("/")
    if not base:
        return []
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            response = await client.get(
                base + "/search",
                params={"q": query, "format": "json", "language": "en"},
                headers={"Accept": "application/json"},
            )
            response.raise_for_status()
            payload = response.json()
        results = []
        for item in payload.get("results", [])[:limit]:
            if not isinstance(item, dict) or not item.get("url"):
                continue
            results.append(
                {
                    "title": str(item.get("title") or item["url"])[:300],
                    "url": str(item["url"])[:2000],
                    "content": str(item.get("content") or "")[:1600],
                    "engine": str(item.get("engine") or "SearXNG"),
                }
            )
        return results
    except (httpx.HTTPError, ValueError, TypeError):
        return []
