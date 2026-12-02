import httpx
import pytest
from unittest.mock import AsyncMock

from app import gateway
from app.registry import GatewayConnection


def _connection(gateway_id: str, priority: int = 100) -> GatewayConnection:
    return GatewayConnection(
        id=gateway_id,
        name=gateway_id,
        base_url=f"https://{gateway_id}.example/v1",
        api_key="test-secret",
        priority=priority,
        timeout_seconds=7.0,
    )


@pytest.mark.asyncio
async def test_completion_uses_configured_gateway_timeout(monkeypatch):
    original_client = httpx.AsyncClient
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={
            "model":"actual-model",
            "choices":[{"message":{"content":"ok"},"finish_reason":"stop"}],
            "usage":{"prompt_tokens":3,"completion_tokens":2,"total_tokens":5},
        }, headers={"x-routed-via":"provider-a"})

    def client_factory(*, timeout):
        seen["timeout"] = timeout
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    result = await gateway._post_completion(_connection("gateway"), "model-a", "system", "user", 32)
    assert seen["timeout"] == 7.0
    assert result["content"] == "ok"
    assert result["provider"] == "provider-a"
    assert result["model"] == "actual-model"
    assert result["gateway"] == "gateway"
    assert result["usage"] == {"prompt_tokens":3,"completion_tokens":2,"total_tokens":5}


@pytest.mark.asyncio
async def test_completion_error_redacts_gateway_credential(monkeypatch):
    original_client = httpx.AsyncClient
    secret = "test-secret"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, text=f"invalid credential {secret}")

    def client_factory(*, timeout):
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    with pytest.raises(gateway.GatewayError) as caught:
        await gateway._post_completion(_connection("gateway"), "model-a", "system", "user", 32)
    assert secret not in str(caught.value)
    assert "[redacted]" in str(caught.value)
    assert caught.value.status_code == 401


@pytest.mark.parametrize(
    "status_code, fallback_allowed",
    [(400, False), (401, False), (403, False), (404, True), (408, True), (409, False), (429, True), (500, True), (503, True)],
)
@pytest.mark.asyncio
async def test_fallback_status_policy_is_bounded_and_explicit(monkeypatch, status_code, fallback_allowed):
    connections = [_connection("first", 1), _connection("second", 2)]
    registry = {
        "configured": True,
        "gateways": [],
        "data": [
            {"id":"first::model-a","model_id":"model-a","gateway_id":"first","available":None,"gateway_priority":1,"catalog_index":0},
            {"id":"second::model-b","model_id":"model-b","gateway_id":"second","available":None,"gateway_priority":2,"catalog_index":1},
        ],
    }

    async def get_registry():
        return registry

    monkeypatch.setattr(gateway, "_connections", lambda: connections)
    monkeypatch.setattr(gateway, "get_model_registry", get_registry)
    monkeypatch.setattr(gateway.settings, "gateway_fallback_attempts", 2)
    success = {"content":"ok","model":"model-b","gateway":"second","gateway_id":"second","provider":"provider-b","usage":{}}
    post = AsyncMock(side_effect=[gateway.GatewayError("upstream error", status_code=status_code), success])
    monkeypatch.setattr(gateway, "_post_completion", post)

    if fallback_allowed:
        result = await gateway.complete(model="auto:balanced", system="s", user="u")
        assert result["content"] == "ok"
        assert result["fallback_count"] == 1
        assert post.await_count == 2
    else:
        with pytest.raises(gateway.GatewayError):
            await gateway.complete(model="auto:balanced", system="s", user="u")
        assert post.await_count == 1


@pytest.mark.asyncio
async def test_explicit_model_fallback_does_not_retry_same_route(monkeypatch):
    connections = [_connection("first", 1)]
    registry = {
        "configured": True,
        "gateways": [],
        "data": [
            {"id":"first::model-a","model_id":"model-a","gateway_id":"first","available":None,"gateway_priority":1,"catalog_index":0},
        ],
    }

    async def get_registry():
        return registry

    monkeypatch.setattr(gateway, "_connections", lambda: connections)
    monkeypatch.setattr(gateway, "get_model_registry", get_registry)
    monkeypatch.setattr(gateway.settings, "gateway_fallback_attempts", 3)
    post = AsyncMock(return_value={"content":"ok"})
    monkeypatch.setattr(gateway, "_post_completion", post)

    result = await gateway.complete(
        model="model-a",
        system="s",
        user="u",
        fallback_strategy="balanced",
    )
    assert result["content"] == "ok"
    assert post.await_count == 1


@pytest.mark.asyncio
async def test_unverified_catalogue_model_can_be_pinned_across_multiple_gateways(monkeypatch):
    connections = [_connection("first", 1), _connection("second", 2)]
    registry = {
        "configured": True,
        "gateways": [],
        "data": [
            {"id":"first::model-a","model_id":"model-a","gateway_id":"first","available":None,"gateway_priority":1,"catalog_index":0},
            {"id":"second::model-b","model_id":"model-b","gateway_id":"second","available":None,"gateway_priority":2,"catalog_index":1},
        ],
    }

    async def get_registry():
        return registry

    monkeypatch.setattr(gateway, "_connections", lambda: connections)
    monkeypatch.setattr(gateway, "get_model_registry", get_registry)
    post = AsyncMock(return_value={"content":"ok"})
    monkeypatch.setattr(gateway, "_post_completion", post)

    result = await gateway.complete(model="model-a", system="s", user="u")
    assert result["content"] == "ok"
    assert post.await_count == 1
    assert post.await_args.args[0].id == "first"


@pytest.mark.asyncio
async def test_model_discovery_marks_catalogue_only_models_unverified(monkeypatch):
    original_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/models")
        return httpx.Response(200, json={"data":[{"id":"model-a","name":"Model A"}]})

    def client_factory(*, timeout):
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    models, status = await gateway._fetch_connection_models(_connection("gateway"))
    assert status["reachable"] is True
    assert status["model_count"] == 1
    assert models[0]["id"] == "gateway::model-a"
    assert models[0]["available"] is None
    assert models[0]["execution_status"] == "unknown"


@pytest.mark.asyncio
async def test_model_discovery_rejects_malformed_catalogue_shape(monkeypatch):
    original_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"data":{"not":"a list"}})

    def client_factory(*, timeout):
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    models, status = await gateway._fetch_connection_models(_connection("gateway"))
    assert models == []
    assert status["reachable"] is False
    assert "did not return a model list" in status["error"]


@pytest.mark.asyncio
async def test_model_discovery_does_not_expose_api_key_in_error(monkeypatch):
    original_client = httpx.AsyncClient
    secret = "test-secret"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, text="unauthorized " + secret)

    def client_factory(*, timeout):
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    models, status = await gateway._fetch_connection_models(_connection("gateway"))
    assert models == []
    assert status["reachable"] is False
    assert secret not in status["error"]


@pytest.mark.parametrize("status_code", [401, 403, 404, 429, 500, 502, 503, 504])
@pytest.mark.asyncio
async def test_model_discovery_records_http_failure_without_marking_gateway_reachable(monkeypatch, status_code):
    original_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code, text="upstream error")

    def client_factory(*, timeout):
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    models, status = await gateway._fetch_connection_models(_connection("gateway"))
    assert models == []
    assert status["reachable"] is False
    assert str(status_code) in status["error"]


@pytest.mark.asyncio
async def test_model_discovery_uses_configured_gateway_timeout(monkeypatch):
    original_client = httpx.AsyncClient
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"data":[]})

    def client_factory(*, timeout):
        seen["timeout"] = timeout
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    models, status = await gateway._fetch_connection_models(_connection("gateway"))
    assert seen["timeout"] == 7.0
    assert models == []
    assert status["reachable"] is True


@pytest.mark.asyncio
async def test_model_discovery_timeout_is_reported_as_unreachable(monkeypatch):
    original_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("simulated timeout", request=request)

    def client_factory(*, timeout):
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    models, status = await gateway._fetch_connection_models(_connection("gateway"))
    assert models == []
    assert status["reachable"] is False
    assert "simulated timeout" in status["error"] or "ReadTimeout" in status["error"]


@pytest.mark.asyncio
async def test_completion_rejects_malformed_response_body(monkeypatch):
    original_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": []})

    def client_factory(*, timeout):
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    with pytest.raises(gateway.GatewayError, match="invalid chat-completion response"):
        await gateway._post_completion(_connection("gateway"), "model-a", "system", "user", 32)


@pytest.mark.asyncio
async def test_gateway_qualified_model_pins_exact_connection(monkeypatch):
    connections = [_connection("first", 1), _connection("second", 2)]
    monkeypatch.setattr(gateway, "_connections", lambda: connections)
    post = AsyncMock(return_value={"content":"ok"})
    monkeypatch.setattr(gateway, "_post_completion", post)

    result = await gateway.complete(
        model="second::exact-model",
        system="system",
        user="user",
    )
    assert result["content"] == "ok"
    assert post.await_count == 1
    assert post.await_args.args[0].id == "second"
    assert post.await_args.args[1] == "exact-model"


@pytest.mark.asyncio
async def test_model_discovery_marks_invalid_json_unreachable(monkeypatch):
    original_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="not-json")

    def client_factory(*, timeout):
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    models, status = await gateway._fetch_connection_models(_connection("gateway"))
    assert models == []
    assert status["reachable"] is False
    assert status["error"]


@pytest.mark.asyncio
async def test_model_discovery_skips_malformed_individual_records(monkeypatch):
    original_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={
            "data":[None, {}, {"id": None}, {"id":"valid-model"}]
        })

    def client_factory(*, timeout):
        return original_client(transport=httpx.MockTransport(handler), timeout=timeout)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", client_factory)
    models, status = await gateway._fetch_connection_models(_connection("gateway"))
    assert status["reachable"] is True
    assert status["model_count"] == 1
    assert [item["model_id"] for item in models] == ["valid-model"]
    assert models[0]["available"] is None
