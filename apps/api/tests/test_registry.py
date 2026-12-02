import pytest

from app.registry import (
    GatewayConfigurationError,
    load_gateway_connections,
    normalise_model,
    rank_models,
)


def test_legacy_single_gateway_settings_remain_supported():
    connections = load_gateway_connections(
        "",
        "http://freellmapi:3001/v1",
        "local-unified-key",
        environ={},
    )

    assert len(connections) == 1
    assert connections[0].id == "default"
    assert connections[0].configured is True
    assert connections[0].models_params == {"execution_status": "ready"}


def test_multiple_gateways_resolve_keys_from_environment_and_hide_secrets():
    raw = (
        '[{"id":"freellmapi","base_url":"http://freellmapi:3001/v1",'
        '"api_key_env":"FLEEDAI_GATEWAY_API_KEY","models_params":{"execution_status":"ready"}},'
        '{"id":"openrouter","base_url":"https://openrouter.ai/api/v1",'
        '"api_key_env":"FLEEDAI_OPENROUTER_API_KEY"}]'
    )
    connections = load_gateway_connections(
        raw,
        "",
        "",
        environ={
            "FLEEDAI_GATEWAY_API_KEY": "local-secret",
            "FLEEDAI_OPENROUTER_API_KEY": "router-secret",
        },
    )

    assert [item.id for item in connections] == ["freellmapi", "openrouter"]
    assert connections[0].api_key == "local-secret"
    assert connections[1].api_key == "router-secret"
    assert "local-secret" not in repr(connections[0])
    assert "router-secret" not in repr(connections[1])


def test_gateway_without_its_required_key_is_not_configured():
    connections = load_gateway_connections(
        '[{"id":"openrouter","base_url":"https://openrouter.ai/api/v1",'
        '"api_key_env":"FLEEDAI_OPENROUTER_API_KEY"}]',
        "",
        "",
        environ={},
    )

    assert connections[0].enabled is True
    assert connections[0].configured is False
    assert "Missing credential" in connections[0].error


@pytest.mark.parametrize(
    "raw",
    [
        '[{"id":"bad id","base_url":"https://example.com/v1"}]',
        '[{"id":"same","base_url":"https://one.example/v1"},{"id":"same","base_url":"https://two.example/v1"}]',
        '[{"id":"unsafe","base_url":"https://user:pass@example.com/v1"}]',
        '[{"id":"badkey","base_url":"https://example.com/v1","api_key_env":"OPENROUTER_API_KEY"}]',
        '[{"id":"inline","base_url":"https://example.com/v1","api_key":"do-not-embed"}]',
        '[{"id":"header","base_url":"https://example.com/v1","headers":{"x-api-key":"do-not-embed"}}]',
        '[{"id":"query","base_url":"https://example.com/v1","models_params":{"api_key":"do-not-embed"}}]',
    ],
)
def test_invalid_gateway_configuration_is_rejected(raw):
    with pytest.raises(GatewayConfigurationError):
        load_gateway_connections(raw, "", "", environ={})


def test_model_normalisation_namespaces_id_and_extracts_capabilities():
    connection = load_gateway_connections(
        '[{"id":"openrouter","name":"OpenRouter","base_url":"https://openrouter.ai/api/v1"}]',
        "",
        "",
        environ={},
    )[0]
    model = normalise_model(
        connection,
        {
            "id": "qwen/qwen3.5-32b",
            "name": "Qwen 3.5 32B",
            "provider_id": "qwen",
            "context_length": 131072,
            "input_modalities": ["text", "image"],
            "supported_parameters": ["tools", "tool_choice", "response_format"],
            "available": True,
            "reliability_score": 82,
            "speed_score": 91,
            "intelligence_score": 95,
        },
        4,
    )

    assert model is not None
    assert model["id"] == "openrouter::qwen/qwen3.5-32b"
    assert model["model_id"] == "qwen/qwen3.5-32b"
    assert model["provider_id"] == "qwen"
    assert model["context_length"] == 131072
    assert {"vision", "tools", "json"}.issubset(set(model["capabilities"]))


def test_ranker_filters_unavailable_and_capabilities_and_uses_strategy_scores():
    models = [
        {
            "id": "fast-model",
            "available": True,
            "capabilities": ["tools"],
            "speed_score": 98,
            "reliability_score": 65,
            "intelligence_score": 45,
        },
        {
            "id": "smart-model",
            "available": True,
            "capabilities": ["tools", "vision"],
            "speed_score": 55,
            "reliability_score": 88,
            "intelligence_score": 99,
        },
        {
            "id": "offline-model",
            "available": False,
            "capabilities": ["tools", "vision"],
            "speed_score": 100,
            "reliability_score": 100,
            "intelligence_score": 100,
        },
    ]

    fast = rank_models(models, strategy="fast", required_capabilities={"tools"})
    smart_vision = rank_models(models, strategy="smart", required_capabilities={"vision"})

    assert [item["id"] for item in fast] == ["fast-model", "smart-model"]
    assert [item["id"] for item in smart_vision] == ["smart-model"]


def test_ranker_can_require_minimum_context_and_normalises_fraction_scores():
    models = [
        {
            "id": "short-context",
            "available": True,
            "context_length": 32768,
            "capabilities": ["tools"],
            "speed_score": 0.95,
            "reliability_score": 0.90,
            "intelligence_score": 0.85,
        },
        {
            "id": "long-context",
            "available": True,
            "context_length": 131072,
            "capabilities": ["tools"],
            "speed_score": 95,
            "reliability_score": 90,
            "intelligence_score": 85,
        },
        {
            "id": "unknown-context",
            "available": True,
            "context_length": None,
            "capabilities": ["tools"],
            "speed_score": 100,
            "reliability_score": 100,
            "intelligence_score": 100,
        },
    ]

    ranked = rank_models(models, strategy="balanced", min_context_length=131072)

    assert [item["id"] for item in ranked] == ["long-context"]
    comparable_scores = rank_models(models[:2], strategy="balanced")
    assert [item["id"] for item in comparable_scores] == ["short-context", "long-context"]

    all_ranked = rank_models(models, strategy="balanced")
    assert {item["id"] for item in all_ranked} == {"short-context", "long-context", "unknown-context"}



def test_model_without_readiness_metadata_remains_unverified():
    connection = load_gateway_connections(
        '[{"id":"gateway","base_url":"https://example.com/v1"}]',
        "",
        "",
        environ={},
    )[0]
    model = normalise_model(connection, {"id": "model-with-no-health-field"}, 0)
    assert model is not None
    assert model["execution_status"] == "unknown"
    assert model["available"] is None
    assert rank_models([model]) == [model]


def test_explicit_execution_status_is_preserved():
    connection = load_gateway_connections(
        '[{"id":"gateway","base_url":"https://example.com/v1"}]',
        "",
        "",
        environ={},
    )[0]
    ready = normalise_model(connection, {"id": "ready", "execution_status": "ready"}, 0)
    offline = normalise_model(connection, {"id": "offline", "execution_status": "offline"}, 1)
    assert ready is not None and ready["available"] is True
    assert offline is not None and offline["available"] is False


def test_ranker_does_not_compare_mixed_metric_scales():
    models = [
        {"id": "fraction", "available": None, "speed_score": 0.95, "gateway_priority": 10, "catalog_index": 0},
        {"id": "percentage", "available": None, "speed_score": 95, "gateway_priority": 10, "catalog_index": 1},
    ]
    ranked = rank_models(models, strategy="fast")
    assert [item["id"] for item in ranked] == ["fraction", "percentage"]


def test_ranker_does_not_compare_metrics_across_gateways():
    models = [
        {
            "id": "first-low-score",
            "gateway_id": "first",
            "gateway_priority": 10,
            "catalog_index": 0,
            "available": True,
            "speed_score": 20,
        },
        {
            "id": "second-high-score",
            "gateway_id": "second",
            "gateway_priority": 20,
            "catalog_index": 0,
            "available": True,
            "speed_score": 99,
        },
        {
            "id": "first-fast",
            "gateway_id": "first",
            "gateway_priority": 10,
            "catalog_index": 1,
            "available": True,
            "speed_score": 80,
        },
    ]
    ranked = rank_models(models, strategy="fast")
    assert [item["id"] for item in ranked] == [
        "first-fast",
        "first-low-score",
        "second-high-score",
    ]


def test_model_normalisation_ignores_non_finite_context_length():
    connection = load_gateway_connections(
        '[{"id":"gateway","base_url":"https://example.com/v1"}]',
        "",
        "",
        environ={},
    )[0]
    model = normalise_model(
        connection,
        {"id":"model-with-invalid-context","context_length":float("inf")},
        0,
    )
    assert model is not None
    assert model["context_length"] is None


def test_model_normalisation_uses_explicit_provider_before_metadata():
    connection = load_gateway_connections(
        '[{"id":"gateway","base_url":"https://example.com/v1"}]',
        "",
        "",
        environ={},
    )[0]
    model = normalise_model(
        connection,
        {
            "id":"model-a",
            "provider_id":"explicit-provider",
            "provider_name":"Explicit provider",
            "metadata":{"provider_id":"metadata-provider","provider":"Metadata provider"},
        },
        0,
    )
    assert model is not None
    assert model["provider_id"] == "explicit-provider"
    assert model["provider"] == "Explicit provider"
